package br.edu.ifrn.encontrou;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class CatalogoController {
    record Catalogo(List<String> categorias, List<String> locais) {}

    @GetMapping({"/api/catalogo", "/api/catalogo.json"})
    Catalogo catalogo() {
        return new Catalogo(
            List.of("Documentos", "Eletrônicos", "Material escolar", "Roupas", "Chaves", "Outros"),
            List.of("Biblioteca", "Refeitório", "Salas de aula", "Quadra", "Laboratórios", "Corredores", "Outro")
        );
    }
}
