package com.uc.ms_security.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import com.uc.ms_security.security.PermissionAuthorizationInterceptor;
import com.uc.ms_security.security.ChatDirectoryAccessInterceptor;
import com.uc.ms_security.controller.ChatDirectoryController;

import lombok.RequiredArgsConstructor;

@Configuration
@RequiredArgsConstructor
public class AuthorizationConfig implements WebMvcConfigurer {

    private final PermissionAuthorizationInterceptor authorizationInterceptor;
    private final ChatDirectoryAccessInterceptor chatDirectoryAccessInterceptor;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(chatDirectoryAccessInterceptor)
                .addPathPatterns(ChatDirectoryController.LOOKUP_PATH, ChatDirectoryController.ACCOUNT_STATUS_PATH,
                    ChatDirectoryController.PEER_NAMES_PATH, ChatDirectoryController.PEER_PHOTO_PATH).order(-1);
        registry.addInterceptor(authorizationInterceptor).addPathPatterns("/api/**");
    }
}
