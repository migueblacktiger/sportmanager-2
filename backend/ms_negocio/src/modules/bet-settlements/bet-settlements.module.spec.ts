import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { BetSettlementsModule } from './bet-settlements.module';
import { BetSettlementsService } from './bet-settlements.service';

const dataSource = {
  options: { type: 'mysql' },
  getRepository: () => ({}),
  entityMetadatas: [],
};

@Global()
@Module({ providers: [{ provide: getDataSourceToken(), useValue: dataSource }], exports: [getDataSourceToken()] })
class FakeDataSourceModule {}

describe('BetSettlementsModule', () => {
  it('resolves its whole provider graph (guard, interceptors, adapters) with the shared ConfigService', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), FakeDataSourceModule, BetSettlementsModule],
    }).compile();
    expect(moduleRef.get(BetSettlementsService)).toBeInstanceOf(BetSettlementsService);
    await moduleRef.close();
  });
});
