# IFRN Encontrou

Site de achados e perdidos do IFRN Campus Lajes.

## Como executar

Com o JDK 17 ou superior e o Maven instalados, execute na raiz do projeto.

```sh
mvn spring-boot:run
```

Acesse [localhost:8080](http://localhost:8080).

O Spring Boot serve a página e fornece as categorias e os locais em `GET /api/catalogo`. A [versão estática](https://trabalho-fernando.almeida-thierry.workers.dev) usa as opções do próprio site quando a API está indisponível.

Contas, objetos e pedidos de devolução ficam no armazenamento local de cada navegador.

## Testes

Execute `mvn verify` para testar a página e a API e gerar o arquivo `target/encontrou-1.0.0.jar`.
