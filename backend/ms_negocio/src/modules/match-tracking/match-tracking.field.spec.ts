import { normalizeSportName, resolveField } from './match-tracking.field';

describe('resolveField', () => {
  it.each([
    ['Fútbol', 'football'], ['Football', 'football'], ['Fútbol sala', 'futsal'], ['Futsal', 'futsal'],
    ['Baloncesto', 'basketball'], ['Voleibol', 'volleyball'], ['Tenis', 'tennis'], ['Balonmano', 'handball'],
  ])('recognizes %s', (name, key) => {
    expect(resolveField([name]).key).toBe(key);
  });

  it('uses the parent sport when the specific one is unknown and falls back to a generic field', () => {
    expect(resolveField(['Playa', 'Futbol']).key).toBe('football');
    expect(resolveField(['Ajedrez']).key).toBe('generic');
    expect(resolveField([]).key).toBe('generic');
  });

  it('draws every marking inside the 0-100 coordinate system', () => {
    for (const name of ['Futbol', 'Futsal', 'Baloncesto', 'Voleibol', 'Tenis', 'Balonmano', 'Otro']) {
      const { markings } = resolveField([name]);
      expect(markings.length).toBeGreaterThan(0);
      for (const shape of markings) {
        const values = Object.entries(shape).filter(([key]) => key !== 'type').map(([, value]) => value as number);
        expect(values.every(value => value >= 0 && value <= 100)).toBe(true);
      }
    }
  });

  it('normalizes accents, case and punctuation', () => {
    expect(normalizeSportName('Fútbol  Sala!')).toBe('futbolsala');
  });
});
