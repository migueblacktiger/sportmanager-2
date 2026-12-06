package com.uc.ms_security.dto.permission;

import com.fasterxml.jackson.annotation.JsonInclude;

public record PermissionValidationResponseDTO(
        boolean allowed,
        @JsonInclude(JsonInclude.Include.NON_NULL) String userId) {
}
