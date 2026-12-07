import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateBetDto } from './dto/create-bet.dto';
import { CreateMatchBettingDto } from './dto/create-match-betting.dto';

const errorsOf = async <T extends object>(type: new () => T, plain: object) =>
  (await validate(plainToInstance(type, plain), { whitelist: true, forbidNonWhitelisted: true }))
    .map(error => error.property);

describe('bets DTOs', () => {
  const bet = { matchId: 3, selection: 'home', stake: 10000, paymentMethodId: 5 };

  it('accepts a valid bet', async () => {
    expect(await errorsOf(CreateBetDto, bet)).toEqual([]);
  });

  it('rejects a client-supplied odd, an unknown selection and bad amounts', async () => {
    expect(await errorsOf(CreateBetDto, { ...bet, odd: 9 })).toContain('odd');
    expect(await errorsOf(CreateBetDto, { ...bet, selection: 'x' })).toContain('selection');
    expect(await errorsOf(CreateBetDto, { ...bet, stake: 0 })).toContain('stake');
    expect(await errorsOf(CreateBetDto, { ...bet, stake: 10.123 })).toContain('stake');
    expect(await errorsOf(CreateBetDto, { ...bet, stake: '100' })).toContain('stake');
  });

  it('requires odds above 1', async () => {
    const config = { homeOdd: 1.5, drawOdd: 3, awayOdd: 4 };
    expect(await errorsOf(CreateMatchBettingDto, config)).toEqual([]);
    expect(await errorsOf(CreateMatchBettingDto, { ...config, drawOdd: 1 })).toContain('drawOdd');
    expect(await errorsOf(CreateMatchBettingDto, { ...config, status: 'paused' })).toContain('status');
  });
});
