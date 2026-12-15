package br.edu.ifrn.encontrou;

import jakarta.servlet.http.HttpSession;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.sql.ResultSet;
import java.sql.SQLException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api")
class Contas {
    private static final String EMAIL_APAC = "apac@ifrn.edu.br";

    record Usuario(long id, String nome, String email, String perfil) {
        boolean apac() { return "apac".equals(perfil); }
    }
    record Cadastro(String nome, String email, String senha, String perfil) {}
    record Login(String email, String senha) {}

    private final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    Contas(JdbcTemplate db) {
        this.db = db;
    }

    @Bean
    ApplicationRunner iniciarApac(@Value("${apac.senha:}") String senha) {
        return args -> {
            if (!senha.isBlank() && buscar(EMAIL_APAC) == null) {
                criar(new Cadastro("Equipe APAC", EMAIL_APAC, senha, "apac"), "apac");
            }
        };
    }

    static Usuario atual(HttpSession sessao) {
        return (Usuario) sessao.getAttribute("usuario");
    }

    static Usuario exigirLogin(HttpSession sessao) {
        Usuario usuario = atual(sessao);
        if (usuario == null) throw new ResponseStatusException(UNAUTHORIZED, "Entre na sua conta para continuar.");
        return usuario;
    }

    static Usuario exigirApac(HttpSession sessao) {
        Usuario usuario = exigirLogin(sessao);
        if (!usuario.apac()) throw new ResponseStatusException(FORBIDDEN, "Acesso restrito à APAC.");
        return usuario;
    }

    static String texto(String valor, int minimo, int maximo, String erro) {
        String s = valor == null ? "" : valor.strip();
        if (s.length() < minimo || s.length() > maximo) throw new ResponseStatusException(BAD_REQUEST, erro);
        return s;
    }

    private String email(String valor) {
        return texto(valor, 3, 254, "Informe seu e-mail.").toLowerCase(Locale.ROOT);
    }

    private Usuario lerUsuario(ResultSet rs) throws SQLException {
        return new Usuario(rs.getLong("id"), rs.getString("nome"), rs.getString("email"), rs.getString("perfil"));
    }

    private Usuario buscar(String email) {
        return db.query("select id, nome, email, perfil from contas where email = ?",
            (rs, linha) -> lerUsuario(rs), email).stream().findFirst().orElse(null);
    }

    private Usuario criar(Cadastro c, String perfil) {
        String nome = texto(c.nome(), 3, 80, "Informe seu nome completo.");
        String email = email(c.email());
        if (!email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")) {
            throw new ResponseStatusException(BAD_REQUEST, "E-mail inválido.");
        }
        if (c.senha() == null || c.senha().length() < 6 || c.senha().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(BAD_REQUEST, "Use pelo menos 6 caracteres e no máximo 72 bytes na senha.");
        }
        try {
            db.update("insert into contas (nome,email,senha,perfil) values (?,?,?,?)",
                nome, email, encoder.encode(c.senha()), perfil);
        } catch (DuplicateKeyException e) {
            throw new ResponseStatusException(CONFLICT, "Já existe uma conta com esse e-mail.");
        }
        return buscar(email);
    }

    @PostMapping("/cadastro")
    void cadastrar(@RequestBody Cadastro dados, HttpServletRequest request) {
        if (!"aluno".equals(dados.perfil()) && !"professor".equals(dados.perfil())) {
            throw new ResponseStatusException(BAD_REQUEST, "Perfil inválido.");
        }
        if (email(dados.email()).equals(EMAIL_APAC)) {
            throw new ResponseStatusException(CONFLICT, "E-mail reservado para a APAC.");
        }
        iniciar(request, criar(dados, dados.perfil()));
    }

    @PostMapping("/apac")
    void cadastrarApac(@RequestBody Cadastro dados, HttpSession sessao) {
        exigirApac(sessao);
        criar(dados, "apac");
    }

    @PostMapping("/login")
    void entrar(@RequestBody Login dados, HttpServletRequest request) {
        String email = email(dados.email());
        String senha = dados.senha();
        if (senha == null || senha.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(UNAUTHORIZED, "E-mail ou senha incorretos.");
        }

        Usuario usuario = db.query("select id, nome, email, perfil, senha from contas where email = ?", rs -> {
            if (!rs.next() || !encoder.matches(senha, rs.getString("senha"))) return null;
            return lerUsuario(rs);
        }, email);
        if (usuario == null) {
            throw new ResponseStatusException(UNAUTHORIZED, "E-mail ou senha incorretos.");
        }
        iniciar(request, usuario);
    }

    private void iniciar(HttpServletRequest request, Usuario usuario) {
        HttpSession sessao = request.getSession();
        request.changeSessionId();
        sessao.setAttribute("usuario", usuario);
    }

    @PostMapping(value = "/sair", consumes = "application/json")
    void sair(HttpSession sessao) {
        sessao.invalidate();
    }

    List<Usuario> visiveis(Usuario usuario) {
        if (usuario == null) return List.of();
        if (!usuario.apac()) return List.of(usuario);
        return db.query("select id, nome, email, perfil from contas order by nome",
            (rs, linha) -> lerUsuario(rs));
    }
}
