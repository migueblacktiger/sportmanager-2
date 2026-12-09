package com.uc.ms_security.dto.chat;

public record ChatLookupResponseDTO(Recipient recipient) {
    public record Recipient(String userId, String displayName) {
    }
}
