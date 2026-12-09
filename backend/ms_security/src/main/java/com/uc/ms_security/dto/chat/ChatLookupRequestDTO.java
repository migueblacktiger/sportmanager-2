package com.uc.ms_security.dto.chat;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ChatLookupRequestDTO(@NotBlank @Email @Size(max = 150) String email) {
}
