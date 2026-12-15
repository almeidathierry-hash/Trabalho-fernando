package br.edu.ifrn.encontrou;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.server.ResponseStatusException;

import static org.springframework.http.HttpStatus.*;

@Configuration
class Sessao implements WebMvcConfigurer, HandlerInterceptor {
    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this)
            .addPathPatterns("/api/**")
            .excludePathPatterns("/api/login", "/api/cadastro");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (request.getMethod().equals("GET") || request.getMethod().equals("HEAD")) return true;
        var usuario = Contas.exigirLogin(request.getSession());
        if (!Long.toString(usuario.id()).equals(request.getHeader("X-Usuario"))) {
            throw new ResponseStatusException(CONFLICT, "A conta mudou em outra aba. Atualize a página.");
        }
        return true;
    }
}
