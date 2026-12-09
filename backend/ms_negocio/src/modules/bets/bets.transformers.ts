import type { ValueTransformer } from 'typeorm';

/** MySQL devuelve los decimal como texto; en el dominio se usan como numero con 2 decimales. */
export const decimalTransformer: ValueTransformer = {
  to: (value?: number | null) => value,
  from: (value?: string | number | null) => (value === null || value === undefined ? value : Number(value)),
};
