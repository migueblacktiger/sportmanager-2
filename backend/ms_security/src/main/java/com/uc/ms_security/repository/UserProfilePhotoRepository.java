package com.uc.ms_security.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.uc.ms_security.entity.UserProfilePhoto;

public interface UserProfilePhotoRepository extends JpaRepository<UserProfilePhoto, Long> {
}
