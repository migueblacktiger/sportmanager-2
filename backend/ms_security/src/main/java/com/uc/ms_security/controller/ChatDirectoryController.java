package com.uc.ms_security.controller;

import com.uc.ms_security.dto.chat.ChatLookupRequestDTO;
import com.uc.ms_security.dto.chat.ChatLookupResponseDTO;
import com.uc.ms_security.service.ChatDirectoryService;
import com.uc.ms_security.dto.chat.ChatAccountStatusDTO;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequiredArgsConstructor
public class ChatDirectoryController {
    public static final String LOOKUP_PATH = "/api/internal/security/chat/recipients/lookup";
    public static final String ACCOUNT_STATUS_PATH = "/api/internal/security/chat/accounts/status";
    public static final String PEER_NAMES_PATH = "/api/internal/security/chat/peers/names";
    public static final String PEER_PHOTO_PATH = "/api/internal/security/chat/peers/photo";
    private final ChatDirectoryService directory;

    public record PeerIds(@NotEmpty @Size(max = 100) List<@NotNull @Pattern(regexp = "[1-9][0-9]{0,18}") String> userIds) {}

    @PostMapping(PEER_NAMES_PATH)
    public List<ChatLookupResponseDTO.Recipient> peerNames(@Valid @RequestBody PeerIds request) {
        return directory.names(request.userIds().stream().map(ChatDirectoryController::parseId).toList());
    }

    @PostMapping(PEER_PHOTO_PATH)
    public ResponseEntity<byte[]> peerPhoto(@Valid @RequestBody ChatAccountStatusDTO.Request request) {
        var photo = directory.photo(parseId(request.userId()));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .contentType(MediaType.parseMediaType(photo.contentType())).body(photo.image());
    }

    @PostMapping(LOOKUP_PATH)
    public ChatLookupResponseDTO lookup(@Valid @RequestBody ChatLookupRequestDTO request) {
        return directory.lookup(request.email());
    }

    @PostMapping(ACCOUNT_STATUS_PATH)
    public ChatAccountStatusDTO.Response accountStatus(@Valid @RequestBody ChatAccountStatusDTO.Request request) {
        return new ChatAccountStatusDTO.Response(directory.isAvailable(parseId(request.userId())));
    }

    private static long parseId(String userId) {
        try {
            return Long.parseLong(userId);
        } catch (NumberFormatException error) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Identificador de cuenta inválido");
        }
    }
}
