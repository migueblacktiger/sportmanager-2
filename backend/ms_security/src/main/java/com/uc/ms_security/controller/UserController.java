package com.uc.ms_security.controller;

import java.util.List;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.uc.ms_security.dto.profile.ProfileResponseDTO;
import com.uc.ms_security.dto.profile.UpdateProfileDTO;
import com.uc.ms_security.dto.user.CreateUserDTO;
import com.uc.ms_security.dto.user.UpdateUserDTO;
import com.uc.ms_security.dto.user.UserDetailResponseDTO;
import com.uc.ms_security.dto.user.UserResponseDTO;
import com.uc.ms_security.dto.user.UserRolesResponseDTO;
import com.uc.ms_security.dto.user.UserSessionsResponseDTO;
import com.uc.ms_security.security.RequestUserContext;
import com.uc.ms_security.service.ProfileService;
import com.uc.ms_security.service.ProfilePhotoService;
import com.uc.ms_security.service.ProfilePhotoService.ProfilePhotoContent;
import com.uc.ms_security.service.UserService;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;
    private final ProfileService profileService;
    private final ProfilePhotoService profilePhotoService;

    @GetMapping("/me/detail")
    public UserDetailResponseDTO findMyDetails(
            @RequestAttribute(RequestUserContext.USER_ID_ATTRIBUTE) Long authenticatedUserId) {
        return userService.findByIdWithProfile(authenticatedUserId);
    }

    @PutMapping("/me")
    public UserResponseDTO updateMyAccount(
            @RequestAttribute(RequestUserContext.USER_ID_ATTRIBUTE) Long authenticatedUserId,
            @Valid @RequestBody UpdateUserDTO dto) {
        return userService.updateMyAccount(authenticatedUserId, dto);
    }

    @PutMapping("/me/profile")
    public ProfileResponseDTO saveMyProfile(
            @RequestAttribute(RequestUserContext.USER_ID_ATTRIBUTE) Long authenticatedUserId,
            @Valid @RequestBody UpdateProfileDTO dto) {
        return profileService.saveForUser(authenticatedUserId, dto);
    }

    @GetMapping("/me/photo")
    public ResponseEntity<byte[]> getMyProfilePhoto(
            @RequestAttribute(RequestUserContext.USER_ID_ATTRIBUTE) Long authenticatedUserId) {
        ProfilePhotoContent photo = profilePhotoService.findByUserId(authenticatedUserId);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(photo.contentType()))
                .cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .body(photo.image());
    }

    @PutMapping(value = "/me/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveMyProfilePhoto(
            @RequestAttribute(RequestUserContext.USER_ID_ATTRIBUTE) Long authenticatedUserId,
            @RequestParam("photo") MultipartFile photo) {
        profilePhotoService.save(authenticatedUserId, photo);
    }

    @DeleteMapping("/me/photo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteMyProfilePhoto(
            @RequestAttribute(RequestUserContext.USER_ID_ATTRIBUTE) Long authenticatedUserId) {
        profilePhotoService.delete(authenticatedUserId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public UserResponseDTO create(@Valid @RequestBody CreateUserDTO dto) {
        return userService.create(dto);
    }

    @GetMapping
    public List<UserResponseDTO> findAll() {
        return userService.findAll();
    }

    @GetMapping("/{id}")
    public UserResponseDTO findById(@PathVariable Long id) {
        return userService.findById(id);
    }

    @GetMapping("/{id}/detail")
    public UserDetailResponseDTO findByIdAndProfile(@PathVariable Long id) {
        return userService.findByIdWithProfile(id);
    }

    @GetMapping("/{id}/detail-with-sessions")
    public UserSessionsResponseDTO findByIdAndSessions(
            @PathVariable Long id) {

        return userService.findByIdAndSessions(id);
    }

    @GetMapping("/{id}/detail-with-roles")
    public UserRolesResponseDTO findByIdAndRoles(
            @PathVariable Long id) {

        return userService.findByIdAndRoles(id);
    }

    @PutMapping("/{id}")
    public UserResponseDTO update(
            @PathVariable Long id,
            @RequestAttribute(RequestUserContext.USER_ID_ATTRIBUTE) Long authenticatedUserId,
            @Valid @RequestBody UpdateUserDTO dto) {
        return id.equals(authenticatedUserId) ? userService.updateMyAccount(id, dto) : userService.update(id, dto);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        userService.delete(id);
    }
}
