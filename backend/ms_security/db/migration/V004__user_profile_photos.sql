-- Store each user's profile photo in MySQL. Apply manually before starting with JPA_DDL_AUTO=validate.
CREATE TABLE user_profile_photos (
    user_id BIGINT NOT NULL,
    content_type VARCHAR(20) NOT NULL,
    image_data MEDIUMBLOB NOT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_user_profile_photos_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
