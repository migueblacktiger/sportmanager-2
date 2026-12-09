# User profile photo

The authenticated user manages their own photo through `ms_security`:

| Method and route | Behavior |
| --- | --- |
| `GET /api/users/me/photo` | Returns the stored JPEG/PNG bytes or 404 when no photo exists |
| `PUT /api/users/me/photo` | Creates or replaces the photo using multipart form field `photo` |
| `DELETE /api/users/me/photo` | Deletes the current user's photo |

All routes require a valid session and derive the user ID from its token. They do not accept a user ID in the
URL or request body. Photos must be JPEG or PNG, no larger than 5 MB or 8 megapixels. They are stored in the
`user_profile_photos` MySQL table and are deleted automatically with their user account.

Before deploying, manually apply `db/migration/V004__user_profile_photos.sql` to the `ms_security` database.
Keep `JPA_DDL_AUTO=validate`; the application does not create or alter the table automatically.
