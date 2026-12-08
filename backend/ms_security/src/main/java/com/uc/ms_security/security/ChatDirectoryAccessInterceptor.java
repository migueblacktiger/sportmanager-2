package com.uc.ms_security.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.server.ResponseStatusException;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class ChatDirectoryAccessInterceptor implements HandlerInterceptor {
    public static final String AUTHENTICATED_ATTRIBUTE = ChatDirectoryAccessInterceptor.class.getName() + ".authenticated";
    private static final Pattern TOKEN_FORMAT = Pattern.compile("[A-Za-z0-9_-]{43,128}");
    private final String token;

    public ChatDirectoryAccessInterceptor(@Value("${app.chat.security-token:}") String token) {
        this.token = token;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!TOKEN_FORMAT.matcher(token).matches()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Directorio de chat no disponible");
        }
        String supplied = request.getHeader("X-Chat-Service-Token");
        if (supplied == null || !MessageDigest.isEqual(token.getBytes(StandardCharsets.UTF_8),
                supplied.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Credencial interna no válida");
        }
        request.setAttribute(AUTHENTICATED_ATTRIBUTE, Boolean.TRUE);
        return true;
    }
}
