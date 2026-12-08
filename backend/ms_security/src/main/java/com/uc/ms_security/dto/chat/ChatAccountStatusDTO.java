package com.uc.ms_security.dto.chat;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public final class ChatAccountStatusDTO {
    private ChatAccountStatusDTO() {}

    public record Request(@NotBlank @Pattern(regexp = "[1-9][0-9]{0,18}") String userId) {}

    public record Response(boolean available) {}
}
