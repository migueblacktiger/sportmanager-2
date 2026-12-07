/**
 * Representacion grafica del espacio de juego de cada deporte. Las marcas se expresan en porcentajes
 * 0-100 del largo (x) y del ancho (y), el mismo sistema de coordenadas de las posiciones, para que el
 * cliente dibuje la pizarra sin conocer las medidas reales. El contorno del campo siempre es el
 * rectangulo completo (0,0)-(100,100).
 */
export type MarkingShape =
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'rect'; x: number; y: number; width: number; height: number }
  | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number };

export interface FieldDefinition {
  key: string;
  name: string;
  length: number;
  width: number;
  unit: 'm';
  markings: MarkingShape[];
}

const round = (value: number): number => Math.round(value * 100) / 100;

class FieldBuilder {
  readonly markings: MarkingShape[] = [];
  constructor(private readonly length: number, private readonly width: number) {}

  private px(meters: number): number { return round((meters / this.length) * 100); }
  private py(meters: number): number { return round((meters / this.width) * 100); }

  line(x1: number, y1: number, x2: number, y2: number): this {
    this.markings.push({ type: 'line', x1: this.px(x1), y1: this.py(y1), x2: this.px(x2), y2: this.py(y2) });
    return this;
  }

  rect(x: number, y: number, width: number, height: number): this {
    this.markings.push({
      type: 'rect', x: this.px(x), y: this.py(y), width: this.px(width), height: this.py(height),
    });
    return this;
  }

  ellipse(cx: number, cy: number, radius: number): this {
    this.markings.push({
      type: 'ellipse', cx: this.px(cx), cy: this.py(cy), rx: this.px(radius), ry: this.py(radius),
    });
    return this;
  }

  halfway(): this { return this.line(this.length / 2, 0, this.length / 2, this.width); }

  /** Rectangulo centrado verticalmente pegado a la linea de fondo izquierda y derecha. */
  endBoxes(depth: number, span: number): this {
    const top = (this.width - span) / 2;
    return this.rect(0, top, depth, span).rect(this.length - depth, top, depth, span);
  }
}

function football(): FieldDefinition {
  const b = new FieldBuilder(105, 68);
  b.halfway().ellipse(52.5, 34, 9.15).endBoxes(16.5, 40.32).endBoxes(5.5, 18.32);
  return { key: 'football', name: 'Futbol', length: 105, width: 68, unit: 'm', markings: b.markings };
}

function futsal(): FieldDefinition {
  const b = new FieldBuilder(40, 20);
  b.halfway().ellipse(20, 10, 3).ellipse(0, 10, 6).ellipse(40, 10, 6);
  return { key: 'futsal', name: 'Futbol sala', length: 40, width: 20, unit: 'm', markings: b.markings };
}

function handball(): FieldDefinition {
  const b = new FieldBuilder(40, 20);
  b.halfway().ellipse(0, 10, 6).ellipse(40, 10, 6).ellipse(0, 10, 9).ellipse(40, 10, 9);
  return { key: 'handball', name: 'Balonmano', length: 40, width: 20, unit: 'm', markings: b.markings };
}

function basketball(): FieldDefinition {
  const b = new FieldBuilder(28, 15);
  b.halfway().ellipse(14, 7.5, 1.8).endBoxes(5.8, 4.9);
  return { key: 'basketball', name: 'Baloncesto', length: 28, width: 15, unit: 'm', markings: b.markings };
}

function volleyball(): FieldDefinition {
  const b = new FieldBuilder(18, 9);
  b.line(9, 0, 9, 9).line(6, 0, 6, 9).line(12, 0, 12, 9);
  return { key: 'volleyball', name: 'Voleibol', length: 18, width: 9, unit: 'm', markings: b.markings };
}

function tennis(): FieldDefinition {
  const b = new FieldBuilder(23.77, 10.97);
  b.line(11.885, 0, 11.885, 10.97)
    .line(0, 1.37, 23.77, 1.37).line(0, 9.6, 23.77, 9.6)
    .line(5.485, 1.37, 5.485, 9.6).line(18.285, 1.37, 18.285, 9.6)
    .line(5.485, 5.485, 18.285, 5.485);
  return { key: 'tennis', name: 'Tenis', length: 23.77, width: 10.97, unit: 'm', markings: b.markings };
}

function generic(): FieldDefinition {
  const b = new FieldBuilder(100, 60);
  b.halfway().ellipse(50, 30, 6);
  return { key: 'generic', name: 'Campo de juego', length: 100, width: 60, unit: 'm', markings: b.markings };
}

/** El orden importa: "futbol sala" debe reconocerse antes que "futbol". */
const RULES: ReadonlyArray<{ pattern: RegExp; build: () => FieldDefinition }> = [
  { pattern: /futsal|futbolsala|microfutbol|futboldesalon|futbolsalon/, build: futsal },
  { pattern: /futbol|football|soccer/, build: football },
  { pattern: /baloncesto|basketball|basquetbol|basket|baloncesto/, build: basketball },
  { pattern: /voleibol|volleyball|voley|voleybol|balonvolea/, build: volleyball },
  { pattern: /tenis|tennis/, build: tennis },
  { pattern: /balonmano|handball/, build: handball },
];

export function normalizeSportName(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Campo del deporte. Recibe el nombre del deporte del torneo seguido de los de sus deportes padre (si
 * los hay); gana el primero que se reconoce. Un deporte desconocido usa un campo rectangular generico.
 */
export function resolveField(sportNames: readonly string[]): FieldDefinition {
  for (const name of sportNames) {
    const normalized = normalizeSportName(name);
    const rule = RULES.find(candidate => candidate.pattern.test(normalized));
    if (rule) return rule.build();
  }
  return generic();
}
