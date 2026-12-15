package br.edu.ifrn.encontrou;

import java.net.URI;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.jdbc.DataSourceBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

@Profile("!test")
@Configuration
class Banco {
    @Bean
    @ConditionalOnProperty(name = "database.url")
    DataSource conexao(@Value("${database.url}") URI banco) {
        String[] acesso = banco.getUserInfo().split(":", 2);
        int porta = banco.getPort() == -1 ? 5432 : banco.getPort();
        return DataSourceBuilder.create()
            .url("jdbc:postgresql://" + banco.getHost() + ":" + porta + banco.getPath())
            .username(acesso[0])
            .password(acesso[1])
            .build();
    }
}
