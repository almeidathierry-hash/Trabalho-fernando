package br.edu.ifrn.encontrou;

import java.util.List;
import java.util.Map;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;

import static org.assertj.core.api.Assertions.assertThat;

@org.springframework.test.context.ActiveProfiles("test")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EncontrouApplicationTests {
    @Autowired
    TestRestTemplate http;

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

    @Autowired
    org.springframework.jdbc.core.JdbcTemplate db;

    @Test
    void exigeLoginParaPublicarEPedir() {
        for (String rota : List.of("/api/objetos", "/api/objetos/1/pedidos")) {
            assertThat(http.postForEntity(rota, Map.of(), String.class).getStatusCode().value()).isEqualTo(401);
        }
    }

    @Test
    void vinculaObjetosEPedidosAContaDaSessao() {
        var cadastro = Map.of("nome", "Conta de teste", "perfil", "aluno",
            "email", "Aluno@example.com", "senha", java.util.UUID.randomUUID().toString());
        var conta = http.postForEntity("/api/cadastro", cadastro, String.class);
        assertThat(conta.getStatusCode().value()).isEqualTo(200);
        var id = db.queryForObject("select id from contas where email='aluno@example.com'", Long.class);
        var headers = new HttpHeaders();
        headers.set(HttpHeaders.COOKIE, conta.getHeaders().getFirst(HttpHeaders.SET_COOKIE).split(";")[0]);
        headers.set("X-Usuario", id.toString());
        var objeto = Map.of("nome","Chaveiro", "categoria","Chaves", "local","CV", "status","achado",
            "data","2026-01-01", "autorId", -1, "foto","data:image/jpeg;base64,/9j/2Q==");
        assertThat(http.postForEntity("/api/objetos", new HttpEntity<>(objeto, headers), String.class)
            .getStatusCode().value()).isEqualTo(200);
        long objetoId = db.queryForObject("select id from objetos where autor_id=?", Long.class, id);
        var pedido = new HttpEntity<>(Map.of("mensagem","Chaveiro de madeira", "solicitanteId", -1), headers);
        String rota = "/api/objetos/" + objetoId + "/pedidos";
        assertThat(http.postForEntity(rota, pedido, String.class).getStatusCode().value()).isEqualTo(200);
        assertThat(http.postForEntity(rota, pedido, String.class).getStatusCode().value()).isEqualTo(409);
        assertThat(db.queryForObject("select solicitante_id from pedidos where objeto_id=?", Long.class, objetoId)).isEqualTo(id);
        assertThat(http.postForEntity("/api/apac", pedido, String.class).getStatusCode().value()).isEqualTo(403);
        var publico = http.getForObject("/api/dados", Objetos.Dados.class);
        assertThat(publico.pedidos()).isEmpty();
        assertThat(publico.usuarios()).isEmpty();
        assertThat(publico.objetos().get(0).autorId()).isNull();
        headers.set("X-Usuario", "-1");
        assertThat(http.postForEntity("/api/objetos", new HttpEntity<>(objeto, headers), String.class)
            .getStatusCode().value()).isEqualTo(409);
        headers.set("X-Usuario", id.toString());
        http.postForEntity("/api/sair", new HttpEntity<>(Map.of(), headers), String.class);
        assertThat(http.postForEntity(rota, pedido, String.class).getStatusCode().value()).isEqualTo(401);
        var login = Map.of("email", "aluno@example.com", "senha", cadastro.get("senha"));
        assertThat(http.postForEntity("/api/login", login, String.class).getStatusCode().value()).isEqualTo(200);
        db.update("update contas set perfil='apac' where id=?", id);
        var admin = http.postForEntity("/api/login", login, String.class);
        headers.set(HttpHeaders.COOKIE, admin.getHeaders().getFirst(HttpHeaders.SET_COOKIE).split(";")[0]);
        var painel = http.exchange("/api/dados", org.springframework.http.HttpMethod.GET,
            new HttpEntity<>(headers), Objetos.Dados.class).getBody();
        assertThat(painel.objetos().get(0).autorId()).isEqualTo(id);
        assertThat(painel.pedidos().get(0).solicitanteId()).isEqualTo(id);
        var analise = new HttpEntity<>(Map.of("aprovar", true), headers);
        assertThat(http.postForEntity("/api/pedidos/" + painel.pedidos().get(0).id(), analise, String.class)
            .getStatusCode().value()).isEqualTo(200);
        assertThat(db.queryForObject("select status from objetos where id=?", String.class, objetoId)).isEqualTo("devolvido");
    }
}
