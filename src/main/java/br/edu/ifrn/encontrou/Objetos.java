package br.edu.ifrn.encontrou;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Base64;
import java.util.List;
import jakarta.servlet.http.HttpSession;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import static br.edu.ifrn.encontrou.Contas.*;
import static br.edu.ifrn.encontrou.CatalogoController.CATALOGO;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api")
class Objetos {
    record Publicacao(String nome, String categoria, String local, LocalDate data, String descricao, String foto, String status) {}
    record Objeto(long id, String codigo, String nome, String categoria, String local, LocalDate data,
                  String descricao, String foto, String status, Long autorId, long criadoEm) {}
    record Pedido(long id, long itemId, long solicitanteId, String mensagem, String situacao,
                  LocalDate data, long criadoEm, String obs, Long analisadoPor) {}
    record Dados(Usuario usuario, List<Usuario> usuarios, List<Objeto> objetos, List<Pedido> pedidos) {}
    record Solicitacao(String mensagem) {}
    record Analise(Boolean aprovar, String obs) {}

    private final JdbcTemplate db;
    private final Contas contas;

    Objetos(JdbcTemplate db, Contas contas) {
        this.db = db;
        this.contas = contas;
    }

    private LocalDate hoje() {
        return LocalDate.now(ZoneId.of("America/Fortaleza"));
    }

    @GetMapping("/dados")
    Dados carregar(HttpSession sessao, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        Usuario u = atual(sessao);
        boolean apac = u != null && u.apac();
        return new Dados(u, contas.visiveis(u), listarObjetos(apac), listarPedidos(u));
    }

    private List<Objeto> listarObjetos(boolean apac) {
        return db.query("""
            select id, nome, categoria, local_objeto, data_objeto, descricao, foto is not null as tem_foto,
                   status, autor_id, criado_em
            from objetos order by id desc
            """, (rs, n) -> {
            long id = rs.getLong("id");
            return new Objeto(id, "AP-%04d".formatted(id), rs.getString("nome"), rs.getString("categoria"),
                rs.getString("local_objeto"), rs.getDate("data_objeto").toLocalDate(), rs.getString("descricao"),
                rs.getBoolean("tem_foto") ? "/api/objetos/" + id + "/foto" : null, rs.getString("status"),
                apac ? rs.getLong("autor_id") : null, rs.getLong("criado_em"));
        });
    }

    private List<Pedido> listarPedidos(Usuario usuario) {
        if (usuario == null) return List.of();
        return db.query(
            "select * from pedidos where solicitante_id=? or ? order by id desc",
            (rs, n) -> new Pedido(rs.getLong("id"), rs.getLong("objeto_id"), rs.getLong("solicitante_id"),
                rs.getString("mensagem"), rs.getString("situacao"), rs.getDate("data_pedido").toLocalDate(),
                rs.getLong("criado_em"), rs.getString("obs"), rs.getObject("analisado_por", Long.class)), usuario.id(), usuario.apac());
    }

    @GetMapping(value = "/objetos/{id}/foto", produces = "image/jpeg")
    byte[] foto(@PathVariable long id) {
        String foto = db.query("select foto from objetos where id=? and foto is not null",
            (rs, n) -> rs.getString(1), id).stream().findFirst().orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Foto indisponível."));
        return Base64.getDecoder().decode(foto);
    }

    @PostMapping("/objetos")
    void publicar(@RequestBody Publicacao p, HttpSession sessao) {
        Usuario u = exigirLogin(sessao);
        String nome = texto(p.nome(), 3, 60, "Informe o nome do objeto.");
        String descricao = texto(p.descricao(), 0, 300, "Descrição muito longa.");
        if (p.local() == null || p.categoria() == null || !CATALOGO.locais().contains(p.local())
            || !CATALOGO.categorias().contains(p.categoria()))
            throw new ResponseStatusException(BAD_REQUEST, "Escolha uma categoria e um local.");
        if (p.data() == null || p.data().isAfter(hoje()) || !("achado".equals(p.status()) || "procurado".equals(p.status()))) {
            throw new ResponseStatusException(BAD_REQUEST, "Confira a data e o tipo de registro.");
        }
        String foto = validarFoto(p.foto(), "achado".equals(p.status()));
        db.update("""
            insert into objetos(autor_id,nome,categoria,local_objeto,data_objeto,descricao,foto,status,criado_em)
            values(?,?,?,?,?,?,?,?,?)
            """, u.id(), nome, p.categoria(), p.local(), p.data(), descricao, foto, p.status(), System.currentTimeMillis());
    }

    private String validarFoto(String imagem, boolean obrigatoria) {
        if (imagem == null) {
            if (obrigatoria) throw new ResponseStatusException(BAD_REQUEST, "Envie uma foto do objeto encontrado.");
            return null;
        }
        String prefixo = "data:image/jpeg;base64,";
        if (!imagem.startsWith(prefixo + "/9j/") || imagem.length() > 1_500_000) {
            throw new ResponseStatusException(BAD_REQUEST, "Escolha uma foto JPEG de até 1 MB.");
        }
        String foto = imagem.substring(prefixo.length());
        try {
            Base64.getDecoder().decode(foto);
            return foto;
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(BAD_REQUEST, "Foto inválida.");
        }
    }

    private void bloquearObjeto(long id) {
        var estados = db.query("select status from objetos where id=? for update", (rs, n) -> rs.getString(1), id);
        if (!estados.contains("achado")) throw new ResponseStatusException(CONFLICT, "Objeto indisponível para devolução.");
    }

    @Transactional
    @PostMapping("/objetos/{id}/pedidos")
    void pedir(@PathVariable long id, @RequestBody Solicitacao pedido, HttpSession sessao) {
        Usuario u = exigirLogin(sessao);
        if (u.apac()) throw new ResponseStatusException(FORBIDDEN, "A APAC apenas analisa pedidos.");
        String mensagem = texto(pedido.mensagem(), 10, 400, "Explique o pedido em 10 a 400 caracteres.");
        bloquearObjeto(id);
        if (db.queryForObject("select count(*) from pedidos where objeto_id=? and solicitante_id=? and situacao='aguardando'",
            Integer.class, id, u.id()) > 0) throw new ResponseStatusException(CONFLICT, "Você já tem um pedido aguardando.");
        db.update("insert into pedidos(objeto_id,solicitante_id,mensagem,data_pedido,criado_em) values(?,?,?,?,?)",
            id, u.id(), mensagem, hoje(), System.currentTimeMillis());
    }

    @Transactional
    @PostMapping("/pedidos/{id}")
    void analisar(@PathVariable long id, @RequestBody Analise analise, HttpSession sessao) {
        Usuario u = exigirApac(sessao);
        boolean aprovar = Boolean.TRUE.equals(analise.aprovar());
        String obs = texto(analise.obs(), aprovar ? 0 : 3, 300, "Informe o motivo da recusa.");
        long objeto = db.query("select objeto_id from pedidos where id=?", (rs, n) -> rs.getLong(1), id)
            .stream().findFirst().orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Pedido inexistente."));
        bloquearObjeto(objeto);
        if (db.update("update pedidos set situacao=?,obs=?,analisado_por=? where id=? and situacao='aguardando'",
            aprovar ? "aprovado" : "recusado", obs, u.id(), id) == 0)
            throw new ResponseStatusException(CONFLICT, "Pedido já analisado.");
        if (aprovar) concluir(objeto, u.id());
    }

    private void concluir(long objeto, long servidor) {
        db.update("update objetos set status='devolvido' where id=?", objeto);
        db.update("update pedidos set situacao='recusado',obs='Objeto já devolvido.',analisado_por=? where objeto_id=? and situacao='aguardando'",
            servidor, objeto);
    }

    @Transactional
    @PostMapping(value = "/objetos/{id}/devolver", consumes = "application/json")
    void devolver(@PathVariable long id, HttpSession sessao) {
        Usuario u = exigirApac(sessao);
        concluir(id, u.id());
    }

    @DeleteMapping("/objetos/{id}")
    void remover(@PathVariable long id, HttpSession sessao) {
        exigirApac(sessao);
        db.update("delete from objetos where id=?", id);
    }
}
