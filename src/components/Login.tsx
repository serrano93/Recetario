import { useState } from 'react';
import { signIn } from '../lib/servidor.js';

/** Recuerda quien entro la ultima vez en este movil, para no teclearlo cada dia. */
const ULTIMO_NOMBRE = 'recetario:ultimo-nombre';

/** Acceso con nombre y contraseña. No se pide email. */
export function Login({ onSkip }: { onSkip: () => void }) {
  const [nombre, setNombre] = useState(() => localStorage.getItem(ULTIMO_NOMBRE) ?? '');
  const [password, setPassword] = useState('');
  const [entrando, setEntrando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const puedeEntrar = nombre.trim() !== '' && password !== '' && !entrando;

  const entrar = async () => {
    if (!puedeEntrar) return;
    setEntrando(true);
    setError(null);
    const err = await signIn(nombre, password);
    if (err) {
      setError(err);
      setEntrando(false);
    } else {
      try {
        localStorage.setItem(ULTIMO_NOMBRE, nombre.trim());
      } catch {
        // Modo privado: no pasa nada, solo habra que teclearlo la proxima vez.
      }
    }
  };

  return (
    <div className="bienvenida">
      <span className="bv-circulo bv-circulo-grande" aria-hidden="true" />
      <span className="bv-circulo bv-circulo-pequeno" aria-hidden="true" />
      <span className="bv-circulo bv-circulo-aro" aria-hidden="true" />

      <div className="bv-marca">
        <img src="/icon-192.png" alt="" width={44} height={44} />
        <span>Laif</span>
      </div>

      <div className="bv-texto">
        <span className="eyebrow">Para los dos</span>
        <h1 className="display">
          Lo que cocináis, lo que soñáis, <em>juntos</em>.
        </h1>
        <p>Recetas para la semana, planes para el finde y las cuentas claras.</p>
      </div>

      <form
        className="bv-form"
        onSubmit={(e) => {
          e.preventDefault();
          void entrar();
        }}
      >
        <div className="field">
          <label htmlFor="nombre">Quién eres</label>
          <input
            id="nombre"
            className="input"
            autoComplete="username"
            autoCapitalize="words"
            placeholder="Andrea o Javier"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="password">Contraseña</label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <button className="btn btn-lg bv-entrar" type="submit" disabled={!puedeEntrar}>
          {entrando ? 'Entrando...' : 'Entrar'}
        </button>

        {error && <div className="banner banner-error">{error}</div>}

        <button className="bv-saltar" type="button" onClick={onSkip}>
          Usar solo en este móvil
        </button>
      </form>
    </div>
  );
}
