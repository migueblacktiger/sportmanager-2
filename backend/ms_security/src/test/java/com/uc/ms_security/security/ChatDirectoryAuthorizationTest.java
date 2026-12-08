package com.uc.ms_security.security;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.util.List;
import java.util.Optional;
import com.uc.ms_security.service.ProfilePhotoService;

import com.uc.ms_security.controller.ChatDirectoryController;
import com.uc.ms_security.entity.Session;
import com.uc.ms_security.entity.User;
import com.uc.ms_security.exception.ApplicationException;
import com.uc.ms_security.exception.ErrorCase;
import com.uc.ms_security.exception.GlobalExceptionHandler;
import com.uc.ms_security.repository.UserRepository;
import com.uc.ms_security.service.AuthService;
import com.uc.ms_security.service.ChatDirectoryService;
import com.uc.ms_security.service.PermissionAuthorizationService;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockMakers;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class ChatDirectoryAuthorizationTest {
    private static final String TOKEN = "s".repeat(43);
    private static final String EMAIL = "ana@example.com";
    private static final String HEADER = "X-Chat-Service-Token";
    private AuthService auth;
    private UserRepository users;
    private PermissionAuthorizationService permissions;
    private MockMvc mvc;

    @BeforeEach
    void setup() {
        var settings = withSettings().mockMaker(MockMakers.SUBCLASS);
        auth = mock(AuthService.class, settings);
        users = mock(UserRepository.class, settings);
        permissions = mock(PermissionAuthorizationService.class, settings);
        when(auth.findValidSession("valid")).thenReturn(session(true));
        when(auth.findValidSession("disabled")).thenReturn(session(false));
        when(auth.findValidSession("expired")).thenThrow(new ApplicationException(ErrorCase.UNAUTHORIZED, "Invalid session"));
        mvc = mockMvc(TOKEN);
    }

    @Test
    void requiresInternalCredentialBeforeCheckingSessionOrRequestBody() throws Exception {
        mvc.perform(request().header("Authorization", "Bearer valid")).andExpect(status().isForbidden());
        mvc.perform(request().header(HEADER, "wrong").header("Authorization", "Bearer valid")).andExpect(status().isForbidden());
        verifyNoInteractions(auth, users, permissions);
    }

    @Test
    void rejectsMissingExpiredOrDisabledDelegatedSessions() throws Exception {
        mvc.perform(request().header(HEADER, TOKEN)).andExpect(status().isUnauthorized());
        mvc.perform(request().header(HEADER, TOKEN).header("Authorization", "Bearer expired")).andExpect(status().isUnauthorized());
        mvc.perform(request().header(HEADER, TOKEN).header("Authorization", "Bearer disabled")).andExpect(status().isUnauthorized());
        verifyNoInteractions(users, permissions);
    }

    @Test
    void returnsOnlyTheEnabledRecipientsExactIdAndDisplayNameWithoutRoleGrants() throws Exception {
        User recipient = new User();
        recipient.setId(Long.MAX_VALUE);
        recipient.setEmail(EMAIL);
        recipient.setName("Ana");
        when(users.findByEmail(EMAIL)).thenReturn(Optional.of(recipient));

        mvc.perform(authenticatedRequest())
                .andExpect(status().isOk())
                .andExpect(content().json("{\"recipient\":{\"userId\":\"9223372036854775807\",\"displayName\":\"Ana\"}}",
                        org.springframework.test.json.JsonCompareMode.STRICT));
        verifyNoInteractions(permissions);
    }

    @Test
    void doesNotDistinguishMissingDisabledOrCollationOnlyMatches() throws Exception {
        mvc.perform(authenticatedRequest()).andExpect(status().isOk())
                .andExpect(content().json("{\"recipient\":null}"));
        User recipient = new User();
        recipient.setEmail(EMAIL);
        recipient.setEnabled(false);
        when(users.findByEmail(EMAIL)).thenReturn(Optional.of(recipient));
        mvc.perform(authenticatedRequest()).andExpect(status().isOk())
                .andExpect(content().json("{\"recipient\":null}"));
        recipient.setEnabled(true);
        recipient.setEmail("aná@example.com");
        mvc.perform(authenticatedRequest()).andExpect(status().isOk())
                .andExpect(content().json("{\"recipient\":null}"));
    }

    @Test
    void rejectsInvalidEmailAndFailsClosedWhenTheCredentialIsNotConfigured() throws Exception {
        mvc.perform(authenticatedRequest().content("{\"email\":\"invalid\"}")).andExpect(status().isBadRequest());
        mockMvc("").perform(authenticatedRequest()).andExpect(status().isServiceUnavailable());
        verifyNoInteractions(users);
    }

    private MockMvc mockMvc(String credential) {
        return MockMvcBuilders.standaloneSetup(new ChatDirectoryController(new ChatDirectoryService(users, mock(ProfilePhotoService.class))))
                .addInterceptors(new ChatDirectoryAccessInterceptor(credential), new PermissionAuthorizationInterceptor(auth, permissions))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test
    void accountStatusRequiresBothCredentialsAndReturnsOnlyAvailability() throws Exception {
        var request = post(ChatDirectoryController.ACCOUNT_STATUS_PATH).contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":\"9223372036854775807\"}");
        mvc.perform(request).andExpect(status().isForbidden());
        mvc.perform(request.header(HEADER, TOKEN)).andExpect(status().isUnauthorized());
        verifyNoInteractions(users);
        when(users.existsByIdAndEnabledTrue(Long.MAX_VALUE)).thenReturn(true, false);
        request.header("Authorization", "Bearer valid");
        mvc.perform(request).andExpect(status().isOk())
                .andExpect(content().json("{\"available\":true}", org.springframework.test.json.JsonCompareMode.STRICT));
        mvc.perform(request).andExpect(status().isOk())
                .andExpect(content().json("{\"available\":false}", org.springframework.test.json.JsonCompareMode.STRICT));
        verifyNoInteractions(permissions);
    }


    @Test
    void peerDirectoryRequiresBothCredentialsAndReturnsOnlyEnabledNames() throws Exception {
        var names = post(ChatDirectoryController.PEER_NAMES_PATH).contentType(MediaType.APPLICATION_JSON)
                .content("{\"userIds\":[\"9223372036854775807\"]}");
        mvc.perform(names.header("Authorization", "Bearer valid")).andExpect(status().isForbidden());
        verifyNoInteractions(users);
        User peer = new User();
        peer.setId(Long.MAX_VALUE);
        peer.setName("Ana");
        when(users.findAllById(List.of(Long.MAX_VALUE))).thenReturn(List.of(peer));
        mvc.perform(names.header(HEADER, TOKEN)).andExpect(status().isOk())
                .andExpect(content().json("[{\"userId\":\"9223372036854775807\",\"displayName\":\"Ana\"}]",
                        org.springframework.test.json.JsonCompareMode.STRICT));
        verifyNoInteractions(permissions);
    }

    private static Session session(boolean enabled) {
        User actor = new User();
        actor.setId(25L);
        actor.setEnabled(enabled);
        Session session = new Session();
        session.setUser(actor);
        return session;
    }

    private static MockHttpServletRequestBuilder request() {
        return post(ChatDirectoryController.LOOKUP_PATH).contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + EMAIL + "\"}");
    }

    private static MockHttpServletRequestBuilder authenticatedRequest() {
        return request().header(HEADER, TOKEN).header("Authorization", "Bearer valid");
    }
}
