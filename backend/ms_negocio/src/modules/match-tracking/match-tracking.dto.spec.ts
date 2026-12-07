import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AssignMatchBallDto } from './dto/assign-match-ball.dto';
import { ConfigureParticipantsDto } from './dto/configure-participants.dto';
import { PositionsQueryDto } from './dto/positions-query.dto';
import { RecordPositionsDto } from './dto/record-positions.dto';

const errors = (type: new () => object, value: object) => validate(plainToInstance(type, value));

describe('match tracking DTOs', () => {
  it('accepts players and the ball with coordinates 0-100', async () => {
    expect(await errors(RecordPositionsDto, { positions: [
      { subject: 'player', playerId: 3, x: 0, y: 100 }, { subject: 'ball', x: 50.55, y: 49.5 },
    ] })).toHaveLength(0);
  });

  it.each([
    [{ positions: [] }],
    [{ positions: [{ subject: 'referee', x: 1, y: 1 }] }],
    [{ positions: [{ subject: 'ball', x: -1, y: 1 }] }],
    [{ positions: [{ subject: 'ball', x: 1, y: 100.01 }] }],
    [{ positions: [{ subject: 'ball', x: 1.234, y: 1 }] }],
    [{ positions: [{ subject: 'ball', x: 'a', y: 1 }] }],
    [{ positions: [{ subject: 'player', playerId: 0, x: 1, y: 1 }] }],
    [{ positions: Array.from({ length: 101 }, () => ({ subject: 'ball', x: 1, y: 1 })) }],
  ])('rejects invalid positions %#', async body => {
    expect((await errors(RecordPositionsDto, body)).length).toBeGreaterThan(0);
  });

  it('validates registered ball identity, participant selections and history queries', async () => {
    expect(await errors(AssignMatchBallDto, { identifier: 'B-10', name: 'Balon oficial' })).toHaveLength(0);
    expect((await errors(AssignMatchBallDto, { identifier: '  ', name: 'Balon oficial' })).length).toBeGreaterThan(0);
    expect(await errors(ConfigureParticipantsDto, {
      participants: [{ playerId: 3, teamId: 4 }, { playerId: 5, teamId: 6 }],
    })).toHaveLength(0);
    expect((await errors(ConfigureParticipantsDto, { participants: [{ playerId: 3, teamId: 4 }] })).length)
      .toBeGreaterThan(0);
    expect(await errors(PositionsQueryDto, { afterId: '5', subject: 'ball', limit: '10' })).toHaveLength(0);
    expect((await errors(PositionsQueryDto, { limit: '5000' })).length).toBeGreaterThan(0);
    expect((await errors(PositionsQueryDto, { subject: 'x' })).length).toBeGreaterThan(0);
  });
});
