import {
  antesDeLaJornada,
  caducaElFijo,
  finDelDia,
  modoDelCodigo,
  ALFABETO,
  caducaEn,
  generarCodigo,
  normalizar,
  segundosRestantes,
  vigente,
} from './codigo-de-sesion.js';

const AHORA = new Date('2026-09-08T15:00:00Z');

describe('el codigo que se proyecta', () => {
  it('tiene seis caracteres', () => {
    expect(generarCodigo()).toHaveLength(6);
  });

  it('no usa caracteres que se confunden al dictarlo', () => {
    // Alguien siempre tiene la camara rota y hay que leerselo en voz alta. 0/O, 1/I/L, 5/S y 8/B
    // son las cuatro parejas que convierten eso en un "no me deja entrar".
    for (const parecido of ['0', 'O', '1', 'I', 'L', '5', 'S', '8', 'B']) {
      expect(ALFABETO).not.toContain(parecido);
    }
  });

  it('sale de todo el alfabeto y no de una parte', () => {
    // Con un sorteo que devuelve el ultimo indice, el codigo tiene que ser el ultimo caracter.
    const ultimo = ALFABETO[ALFABETO.length - 1];
    expect(generarCodigo((max) => max - 1)).toBe(ultimo?.repeat(6));
  });

  it('dos codigos seguidos no son el mismo', () => {
    // No es una prueba de aleatoriedad: es que no se quede fijo, que es el fallo que se ve.
    const muchos = new Set(Array.from({ length: 50 }, () => generarCodigo()));
    expect(muchos.size).toBeGreaterThan(1);
  });
});

describe('cuanto vive', () => {
  it('caduca a los 90 segundos', () => {
    expect(caducaEn(AHORA).toISOString()).toBe('2026-09-08T15:01:30.000Z');
  });

  it('sirve mientras no ha caducado', () => {
    expect(vigente(caducaEn(AHORA), AHORA)).toBe(true);
    expect(vigente(caducaEn(AHORA), new Date('2026-09-08T15:01:29Z'))).toBe(true);
  });

  it('deja de servir justo al caducar', () => {
    expect(vigente(caducaEn(AHORA), new Date('2026-09-08T15:01:30Z'))).toBe(false);
    expect(vigente(caducaEn(AHORA), new Date('2026-09-08T15:05:00Z'))).toBe(false);
  });

  it('sin fecha de caducidad NO sirve', () => {
    // Una jornada vieja puede arrastrar un codigo de una prueba; darlo por bueno para siempre es
    // exactamente lo que la rotacion viene a evitar.
    expect(vigente(null, AHORA)).toBe(false);
    expect(vigente(undefined, AHORA)).toBe(false);
  });

  it('dice los segundos que le quedan, para la cuenta atras', () => {
    expect(segundosRestantes(caducaEn(AHORA), AHORA)).toBe(90);
    expect(segundosRestantes(caducaEn(AHORA), new Date('2026-09-08T15:01:00Z'))).toBe(30);
    expect(segundosRestantes(caducaEn(AHORA), new Date('2026-09-08T15:02:00Z'))).toBe(0);
    expect(segundosRestantes(null, AHORA)).toBe(0);
  });
});

describe('lo que se teclea', () => {
  it('se acepta en minusculas, con espacios y con guiones', () => {
    // Rechazar "a3f-9kq" cuando el codigo es "A3F9KQ" es rechazar a alguien por como escribe.
    expect(normalizar('a3f-9kq')).toBe('A3F9KQ');
    expect(normalizar(' A3F 9KQ ')).toBe('A3F9KQ');
  });

  it('no inventa nada: lo que no es letra ni numero se cae', () => {
    expect(normalizar('A3F#9KQ!')).toBe('A3F9KQ');
  });
});

describe('el codigo FIJO', () => {
  // 10 de diciembre, 8 a. m. en Colombia (13:00 UTC).
  const manana = new Date('2026-12-10T13:00:00.000Z');

  it('vale hasta las 23:59:59 de ese dia en Colombia', () => {
    expect(finDelDia(manana).toISOString()).toBe('2026-12-11T04:59:59.000Z');
  });

  it('a las 8 p. m. de Colombia sigue siendo el mismo dia (no el siguiente en UTC)', () => {
    const noche = new Date('2026-12-11T01:00:00.000Z');
    expect(finDelDia(noche).toISOString()).toBe('2026-12-11T04:59:59.000Z');
  });

  it('un codigo se reconoce fijo o rotativo por su caducidad', () => {
    expect(modoDelCodigo(finDelDia(manana))).toBe('FIJO');
    expect(modoDelCodigo(caducaEn(manana))).toBe('ROTATIVO');
  });
});

describe('hasta cuando vale el codigo FIJO', () => {
  const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  // 14 de diciembre, 10 a. m. en Colombia.
  const ahora = new Date('2026-12-14T15:00:00.000Z');

  it('abierto la vispera, vale hasta el final del dia de la jornada, no de hoy', () => {
    expect(caducaElFijo(ahora, dia('2026-12-15')).toISOString()).toBe('2026-12-16T04:59:59.000Z');
  });

  it('el mismo dia de la jornada, hasta las 11:59 p. m. de hoy', () => {
    expect(caducaElFijo(ahora, dia('2026-12-14')).toISOString()).toBe('2026-12-15T04:59:59.000Z');
  });

  it('si la jornada ya paso o no tiene fecha, hasta el final de hoy', () => {
    expect(caducaElFijo(ahora, dia('2026-12-01')).toISOString()).toBe('2026-12-15T04:59:59.000Z');
    expect(caducaElFijo(ahora, null).toISOString()).toBe('2026-12-15T04:59:59.000Z');
  });

  it('se reconoce como fijo aunque caduque otro dia', () => {
    expect(modoDelCodigo(caducaElFijo(ahora, dia('2026-12-20')))).toBe('FIJO');
  });

  it('antes del dia de la jornada no se marca; ese dia y despues, si', () => {
    expect(antesDeLaJornada(ahora, dia('2026-12-15'))).toBe(true);
    expect(antesDeLaJornada(ahora, dia('2026-12-14'))).toBe(false);
    expect(antesDeLaJornada(ahora, null)).toBe(false);
  });
});
