package br.edu.ifrn.encontrou;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;

import static org.assertj.core.api.Assertions.assertThat;

@ActiveProfiles("test")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EncontrouApplicationTests {
    @Autowired
    TestRestTemplate http;

    @Autowired
    JdbcTemplate db;

    @Test
    void carregaPaginaInicialEArquivosEstaticos() {
        assertThat(http.getForObject("/", String.class)).contains("Achados e Perdidos", "form-postar");
        assertThat(http.getForObject("/app.js", String.class)).contains("api('catalogo')", "api('dados')");
        assertThat(http.getForObject("/style.css", String.class)).contains(".botao");
    }

    @Test
    void listaCategoriasELocaisDoCampus() {
        var catalogo = http.getForObject("/api/catalogo", CatalogoController.Catalogo.class);
        assertThat(catalogo.categorias()).contains("Eletrônicos", "Material escolar");
        assertThat(catalogo.locais()).contains("Biblioteca", "Refeitório", "CV");
    }

    @Test
    void exigeLoginParaPublicarEPedir() {
        for (String rota : List.of("/api/objetos", "/api/objetos/1/pedidos")) {
            assertThat(http.postForEntity(rota, Map.of(), String.class).getStatusCode().value()).isEqualTo(401);
        }
    }

    private HttpHeaders cadastrar(String email, String senha) {
        var cadastro = Map.of("nome", "Conta de teste", "perfil", "aluno",
            "email", email, "senha", senha);
        var conta = http.postForEntity("/api/cadastro", cadastro, String.class);
        assertThat(conta.getStatusCode().value()).isEqualTo(200);
        var id = db.queryForObject("select id from contas where email=?", Long.class, email);
        var headers = new HttpHeaders();
        headers.set(HttpHeaders.COOKIE, conta.getHeaders().getFirst(HttpHeaders.SET_COOKIE).split(";")[0]);
        headers.set("X-Usuario", id.toString());
        return headers;
    }

    @Test
    void loginIgnoraMaiusculasNoEmailESairEncerraSessao() {
        String senha = UUID.randomUUID().toString();
        var headers = cadastrar("acesso@example.com", senha);
        var sair = new HttpEntity<>(Map.of(), headers);
        assertThat(http.postForEntity("/api/sair", sair, String.class).getStatusCode().value()).isEqualTo(200);
        assertThat(http.postForEntity("/api/objetos", sair, String.class).getStatusCode().value()).isEqualTo(401);

        var login = Map.of("email", "Acesso@example.com", "senha", senha);
        assertThat(http.postForEntity("/api/login", login, String.class).getStatusCode().value()).isEqualTo(200);
    }

    @Test
    void bloqueiaCadastroDeServidorEContaTrocadaEmOutraAba() {
        var headers = cadastrar("permissoes@example.com", UUID.randomUUID().toString());
        var cadastro = new HttpEntity<>(Map.of("nome", "Servidor"), headers);
        assertThat(http.postForEntity("/api/apac", cadastro, String.class).getStatusCode().value()).isEqualTo(403);
        headers.set("X-Usuario", "-1");
        var objeto = new HttpEntity<>(Map.of(), headers);
        assertThat(http.postForEntity("/api/objetos", objeto, String.class).getStatusCode().value()).isEqualTo(409);
    }

    @Test
    void vinculaObjetosEPedidosAContaDaSessao() {
        String senha = UUID.randomUUID().toString();
        var headers = cadastrar("aluno@example.com", senha);
        long id = Long.parseLong(headers.getFirst("X-Usuario"));
        var objeto = Map.of("nome", "Chaveiro", "categoria", "Chaves", "local", "CV", "status", "achado",
            "data", "2026-01-01", "autorId", -1, "foto", "data:image/jpeg;base64,/9j/2Q==");
        assertThat(http.postForEntity("/api/objetos", new HttpEntity<>(objeto, headers), String.class)
            .getStatusCode().value()).isEqualTo(200);
        long objetoId = db.queryForObject("select id from objetos where autor_id=?", Long.class, id);
        var pedido = new HttpEntity<>(Map.of("mensagem", "Chaveiro de madeira", "solicitanteId", -1), headers);
        String rota = "/api/objetos/" + objetoId + "/pedidos";
        assertThat(http.postForEntity(rota, pedido, String.class).getStatusCode().value()).isEqualTo(200);
        assertThat(http.postForEntity(rota, pedido, String.class).getStatusCode().value()).isEqualTo(409);
        assertThat(db.queryForObject("select solicitante_id from pedidos where objeto_id=?", Long.class, objetoId)).isEqualTo(id);
        var publico = http.getForObject("/api/dados", Objetos.Dados.class);
        assertThat(publico.pedidos()).isEmpty();
        assertThat(publico.usuarios()).isEmpty();
        assertThat(publico.objetos().get(0).autorId()).isNull();

        var login = Map.of("email", "aluno@example.com", "senha", senha);
        db.update("update contas set perfil='apac' where id=?", id);
        var admin = http.postForEntity("/api/login", login, String.class);
        headers.set(HttpHeaders.COOKIE, admin.getHeaders().getFirst(HttpHeaders.SET_COOKIE).split(";")[0]);
        var painel = http.exchange("/api/dados", HttpMethod.GET,
            new HttpEntity<>(headers), Objetos.Dados.class).getBody();
        assertThat(painel.objetos().get(0).autorId()).isEqualTo(id);
        assertThat(painel.pedidos().get(0).solicitanteId()).isEqualTo(id);
        var analise = new HttpEntity<>(Map.of("aprovar", true), headers);
        assertThat(http.postForEntity("/api/pedidos/" + painel.pedidos().get(0).id(), analise, String.class)
            .getStatusCode().value()).isEqualTo(200);
        assertThat(db.queryForObject("select status from objetos where id=?", String.class, objetoId)).isEqualTo("devolvido");
    }
}
