package br.edu.ifrn.encontrou;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EncontrouApplicationTests {
    @Autowired
    TestRestTemplate http;

    @Test
    void carregaPaginaInicialEArquivosEstaticos() {
        assertThat(http.getForObject("/", String.class)).contains("Achados e Perdidos", "form-postar");
        assertThat(http.getForObject("/app.js", String.class)).contains("api/catalogo");
        assertThat(http.getForObject("/style.css", String.class)).contains(".botao");
    }

    @Test
    void listaCategoriasELocaisDoCampus() {
        var catalogo = http.getForObject("/api/catalogo", CatalogoController.Catalogo.class);
        assertThat(catalogo.categorias()).contains("Eletrônicos", "Material escolar");
        assertThat(catalogo.locais()).contains("Biblioteca", "Refeitório");
    }

    @Test
    void confereCatalogoPublicado() throws IOException {
        var arquivo = Path.of("api", "catalogo.json");
        var resposta = http.getForObject("/api/catalogo.json", String.class);
        if (Boolean.getBoolean("exportarCatalogo")) {
            Files.createDirectories(arquivo.getParent());
            Files.writeString(arquivo, resposta + "\n");
        }
        assertThat(Files.readString(arquivo).trim())
            .as("Atualize o catálogo com mvn test -DexportarCatalogo=true")
            .isEqualTo(resposta);
    }
}
