package com.uc.ms_security.service;

import com.uc.ms_security.dto.chat.ChatLookupResponseDTO;
import com.uc.ms_security.entity.User;
import com.uc.ms_security.repository.UserRepository;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class ChatDirectoryService {
    private final UserRepository users;
    private final ProfilePhotoService photos;

    @Transactional(readOnly = true)
    public List<ChatLookupResponseDTO.Recipient> names(List<Long> userIds) {
        return users.findAllById(userIds).stream()
                .filter(User::isEnabled)
                .map(user -> new ChatLookupResponseDTO.Recipient(user.getId().toString(), user.getName()))
                .toList();
    }

    @Transactional(readOnly = true)
    public ProfilePhotoService.ProfilePhotoContent photo(Long userId) {
        if (!isAvailable(userId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Cuenta no disponible");
        }
        return photos.findByUserId(userId);
    }

    @Transactional(readOnly = true)
    public ChatLookupResponseDTO lookup(String email) {
        var recipient = users.findByEmail(email)
                .filter(User::isEnabled)
                // Preserve exact-email semantics even on an accent-insensitive database collation.
                .filter(user -> user.getEmail().equalsIgnoreCase(email))
                .map(user -> new ChatLookupResponseDTO.Recipient(user.getId().toString(), user.getName()));
        return new ChatLookupResponseDTO(recipient.orElse(null));
    }

    @Transactional(readOnly = true)
    public boolean isAvailable(Long userId) {
        return users.existsByIdAndEnabledTrue(userId);
    }
}
