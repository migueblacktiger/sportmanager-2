import { Entity, PrimaryColumn } from 'typeorm';

@Entity('hinchas')
export class Hincha {
  // Referencia lógica a User.id en la base independiente de ms_security.
  @PrimaryColumn({ name: 'user_id', type: 'bigint' })
  userId!: string;
}
