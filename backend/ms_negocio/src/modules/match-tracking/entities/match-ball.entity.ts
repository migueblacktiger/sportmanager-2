import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('match_balls')
@Index('UQ_match_balls_identifier', ['identifier'], { unique: true })
@Check('CHK_match_balls_identifier', 'CHAR_LENGTH(TRIM(`identifier`)) > 0')
@Check('CHK_match_balls_name', 'CHAR_LENGTH(TRIM(`name`)) > 0')
export class MatchBall {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 80, charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  identifier!: string;

  @Column({ type: 'varchar', length: 80, charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  name!: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}
