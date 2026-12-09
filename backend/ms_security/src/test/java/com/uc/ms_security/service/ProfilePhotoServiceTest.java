package com.uc.ms_security.service;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Optional;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

import com.uc.ms_security.entity.UserProfilePhoto;
import com.uc.ms_security.repository.UserProfilePhotoRepository;

@ExtendWith(MockitoExtension.class)
class ProfilePhotoServiceTest {

    @Mock
    private UserProfilePhotoRepository repository;

    private ProfilePhotoService service;

    @BeforeEach
    void setUp() {
        service = new ProfilePhotoService(repository);
    }

    @Test
    void savesAValidatedPngAndCanReplaceAnExistingPhoto() throws IOException {
        byte[] image = png();
        UserProfilePhoto existing = new UserProfilePhoto();
        existing.setUserId(7L);
        existing.setCreatedAt(java.time.LocalDateTime.now());
        when(repository.findById(7L)).thenReturn(Optional.of(existing));

        service.save(7L, new MockMultipartFile("photo", "avatar.png", "image/png", image));

        ArgumentCaptor<UserProfilePhoto> captor = ArgumentCaptor.forClass(UserProfilePhoto.class);
        verify(repository).save(captor.capture());
        assertEquals(7L, captor.getValue().getUserId());
        assertEquals("image/png", captor.getValue().getContentType());
        assertArrayEquals(image, captor.getValue().getImageData());
        assertEquals(existing.getCreatedAt(), captor.getValue().getCreatedAt());
        org.junit.jupiter.api.Assertions.assertNotNull(captor.getValue().getUpdatedAt());
    }

    @Test
    void rejectsContentThatDoesNotMatchTheDeclaredImageType() throws IOException {
        MockMultipartFile image = new MockMultipartFile("photo", "avatar.png", "image/png", jpeg());

        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> service.save(7L, image));

        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        verify(repository, never()).save(any(UserProfilePhoto.class));
    }

    @Test
    void rejectsUnsupportedMediaTypesAndOversizedImagesBeforeSaving() throws IOException {
        ResponseStatusException unsupported = assertThrows(
                ResponseStatusException.class,
                () -> service.save(7L, new MockMultipartFile("photo", "avatar.svg", "image/svg+xml", png()))
        );
        assertEquals(HttpStatus.UNSUPPORTED_MEDIA_TYPE, unsupported.getStatusCode());

        byte[] oversized = new byte[(int) ProfilePhotoService.MAX_PHOTO_BYTES + 1];
        ResponseStatusException tooLarge = assertThrows(
                ResponseStatusException.class,
                () -> service.save(7L, new MockMultipartFile("photo", "large.png", "image/png", oversized))
        );
        assertEquals(HttpStatus.PAYLOAD_TOO_LARGE, tooLarge.getStatusCode());
        verify(repository, never()).save(any(UserProfilePhoto.class));
    }

    @Test
    void returnsNotFoundWhenThereIsNoPhotoToReadOrDelete() {
        when(repository.findById(7L)).thenReturn(Optional.empty());
        when(repository.existsById(7L)).thenReturn(false);

        assertEquals(HttpStatus.NOT_FOUND,
                assertThrows(ResponseStatusException.class, () -> service.findByUserId(7L)).getStatusCode());
        assertEquals(HttpStatus.NOT_FOUND,
                assertThrows(ResponseStatusException.class, () -> service.delete(7L)).getStatusCode());
        verify(repository, never()).deleteById(7L);
    }

    private byte[] png() throws IOException {
        return encode("png");
    }

    private byte[] jpeg() throws IOException {
        return encode("jpeg");
    }

    private byte[] encode(String format) throws IOException {
        BufferedImage image = new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, format, output);
        return output.toByteArray();
    }
}
