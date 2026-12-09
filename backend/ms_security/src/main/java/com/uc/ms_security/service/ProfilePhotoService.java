package com.uc.ms_security.service;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Iterator;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import com.uc.ms_security.entity.UserProfilePhoto;
import com.uc.ms_security.repository.UserProfilePhotoRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional
public class ProfilePhotoService {

    public static final long MAX_PHOTO_BYTES = 5L * 1024 * 1024;
    private static final int MAX_DIMENSION = 4096;
    private static final long MAX_PIXELS = 8_000_000;

    private final UserProfilePhotoRepository repository;

    @Transactional(readOnly = true)
    public ProfilePhotoContent findByUserId(Long userId) {
        UserProfilePhoto photo = repository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "El usuario no tiene foto de perfil"));
        return new ProfilePhotoContent(photo.getContentType(), photo.getImageData());
    }

    public void save(Long userId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw invalidPhoto("Selecciona una imagen JPEG o PNG.");
        }
        if (file.getSize() > MAX_PHOTO_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "La foto no debe superar 5 MB.");
        }

        byte[] image;
        try {
            image = file.getBytes();
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "No se pudo leer la imagen.", exception);
        }
        String contentType = validateImage(image, file.getContentType());
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);

        UserProfilePhoto photo = repository.findById(userId).orElseGet(UserProfilePhoto::new);
        if (photo.getCreatedAt() == null) {
            photo.setUserId(userId);
            photo.setCreatedAt(now);
        }
        photo.setContentType(contentType);
        photo.setImageData(image);
        photo.setUpdatedAt(now);
        repository.save(photo);
    }

    public void delete(Long userId) {
        if (!repository.existsById(userId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "El usuario no tiene foto de perfil.");
        }
        repository.deleteById(userId);
    }

    private String validateImage(byte[] bytes, String declaredType) {
        if (!"image/jpeg".equals(declaredType) && !"image/png".equals(declaredType)) {
            throw unsupportedPhoto();
        }

        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            if (input == null) {
                throw invalidPhoto("El archivo no contiene una imagen válida.");
            }
            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw invalidPhoto("El archivo no contiene una imagen JPEG o PNG válida.");
            }

            ImageReader reader = readers.next();
            try {
                reader.setInput(input, true, true);
                String detectedType = switch (reader.getFormatName().toUpperCase()) {
                    case "JPEG", "JPG" -> "image/jpeg";
                    case "PNG" -> "image/png";
                    default -> throw unsupportedPhoto();
                };
                if (!detectedType.equals(declaredType)) {
                    throw invalidPhoto("El contenido de la imagen no coincide con su formato declarado.");
                }

                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width < 1 || height < 1 || width > MAX_DIMENSION || height > MAX_DIMENSION
                        || (long) width * height > MAX_PIXELS) {
                    throw invalidPhoto("La imagen no debe superar 4096 x 4096 píxeles ni 8 megapíxeles.");
                }
                BufferedImage decoded = reader.read(0);
                if (decoded == null) {
                    throw invalidPhoto("El archivo no contiene una imagen válida.");
                }
                return detectedType;
            } finally {
                reader.dispose();
            }
        } catch (IOException exception) {
            throw invalidPhoto("El archivo no contiene una imagen JPEG o PNG válida.");
        }
    }

    private ResponseStatusException invalidPhoto(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private ResponseStatusException unsupportedPhoto() {
        return new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Solo se admiten imágenes JPEG o PNG.");
    }

    public record ProfilePhotoContent(String contentType, byte[] image) {
    }
}
