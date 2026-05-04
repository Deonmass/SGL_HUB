import { FormEvent, useEffect, useMemo, useState } from 'react';
import logo from '../images/globe.png';
import { supabase } from '../services/supabase';

type PlatformRecord = {
  id: number;
  name: string;
  description: string;
  href: string;
};

type Platform = PlatformRecord & {
  accent: string;
  ring: string;
};

type HubLinkRow = {
  id: number;
  Nom: string;
  description: string | null;
  lien: string | null;
};

const particles = Array.from({ length: 24 }, (_, index) => ({
  id: index,
  left: `${(index * 11.7) % 100}%`,
  size: 2 + (index % 4) * 1.5,
  delay: `${(index % 9) * 0.7}s`,
  duration: `${8 + (index % 6)}s`,
}));

const accentStyles = [
  { accent: 'from-red-500 to-rose-500', ring: 'shadow-red-500/40' },
  { accent: 'from-red-500 to-orange-500', ring: 'shadow-red-500/40' },
  { accent: 'from-rose-500 to-red-600', ring: 'shadow-rose-500/40' },
  { accent: 'from-orange-500 to-red-600', ring: 'shadow-orange-500/40' },
];

type LinkStatus = 'idle' | 'checking' | 'valid' | 'invalid' | 'duplicate';

const normalizeUrl = (value: string): string => {
  try {
    const parsed = new URL(value.trim());
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.protocol}//${parsed.host}${pathname}${parsed.search}${parsed.hash}`.toLowerCase();
  } catch {
    return value.trim().toLowerCase();
  }
};

export default function Accuile() {
  const [platformSeeds, setPlatformSeeds] = useState<PlatformRecord[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [href, setHref] = useState('');
  const [description, setDescription] = useState('');
  const [linkStatus, setLinkStatus] = useState<LinkStatus>('idle');
  const [linkFeedback, setLinkFeedback] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const loadPlatforms = async () => {
      try {
        const { data, error } = await supabase
          .from('hub_link')
          .select('id, Nom, description, lien')
          .order('id', { ascending: true });
        if (error) {
          throw error;
        }
        const mapped = (data as HubLinkRow[]).map((row) => ({
          id: row.id,
          name: row.Nom,
          description: row.description ?? '',
          href: row.lien ?? '',
        }));
        setPlatformSeeds(mapped);
      } catch (error) {
        console.error('Failed to load platforms:', error);
      }
    };
    void loadPlatforms();
  }, []);

  const platforms = useMemo<Platform[]>(
    () =>
      platformSeeds.map((platform, index) => {
        const style = accentStyles[index % accentStyles.length];
        return {
          ...platform,
          accent: style.accent,
          ring: style.ring,
        };
      }),
    [platformSeeds]
  );

  useEffect(() => {
    if (!isModalOpen) return;
    const raw = href.trim();
    if (!raw) {
      setLinkStatus('idle');
      setLinkFeedback('');
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      setLinkStatus('invalid');
      setLinkFeedback('Lien invalide : format attendu https://...');
      return;
    }

    if (!/^https?:$/i.test(parsed.protocol)) {
      setLinkStatus('invalid');
      setLinkFeedback('Seuls les liens http:// ou https:// sont acceptes.');
      return;
    }

    const currentNormalized = normalizeUrl(raw);
    const duplicate = platformSeeds.some((platform) => {
      if (editingId !== null && platform.id === editingId) return false;
      return normalizeUrl(platform.href) === currentNormalized;
    });

    if (duplicate) {
      setLinkStatus('duplicate');
      setLinkFeedback('Ce lien existe deja dans la liste.');
      return;
    }

    setLinkStatus('checking');
    setLinkFeedback('Verification du lien...');

    const timeoutId = window.setTimeout(() => {
      void fetch(raw, { method: 'GET', mode: 'no-cors', cache: 'no-store' })
        .then(() => {
          setLinkStatus('valid');
          setLinkFeedback('Lien verifie.');
        })
        .catch(() => {
          setLinkStatus('invalid');
          setLinkFeedback("Impossible de verifier ce lien. Verifie l'URL.");
        });
    }, 550);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [href, platformSeeds, editingId, isModalOpen]);

  const handleAddPlatform = async (event: FormEvent) => {
    event.preventDefault();
    const normalizedHref = href.trim();
    if (!name.trim() || !description.trim() || !normalizedHref) return;
    if (linkStatus !== 'valid') return;

    setIsSaving(true);
    try {
      if (editingId === null) {
        const { data, error } = await supabase
          .from('hub_link')
          .insert([{ Nom: name.trim(), description: description.trim(), lien: normalizedHref }])
          .select('id, Nom, description, lien')
          .single();
        if (error) throw error;
        const created = data as HubLinkRow;
        setPlatformSeeds((prev) => [
          ...prev,
          {
            id: created.id,
            name: created.Nom,
            description: created.description ?? '',
            href: created.lien ?? '',
          },
        ]);
      } else {
        const { data, error } = await supabase
          .from('hub_link')
          .update({ Nom: name.trim(), description: description.trim(), lien: normalizedHref })
          .eq('id', editingId)
          .select('id, Nom, description, lien')
          .single();
        if (error) throw error;
        const updated = data as HubLinkRow;
        setPlatformSeeds((prev) =>
          prev.map((platform) =>
            platform.id === editingId
              ? {
                  id: updated.id,
                  name: updated.Nom,
                  description: updated.description ?? '',
                  href: updated.lien ?? '',
                }
              : platform
          )
        );
      }
    } catch (error) {
      console.error('Failed to save platform:', error);
      return;
    } finally {
      setIsSaving(false);
    }

    setName('');
    setHref('');
    setDescription('');
    setEditingId(null);
    setLinkStatus('idle');
    setLinkFeedback('');
    setIsModalOpen(false);
  };

  const handleDeletePlatform = async (id: number) => {
    try {
      const { error } = await supabase.from('hub_link').delete().eq('id', id);
      if (error) throw error;
      setPlatformSeeds((prev) => prev.filter((platform) => platform.id !== id));
    } catch (error) {
      console.error('Failed to delete platform:', error);
    }
  };

  const handleStartEdit = (platform: PlatformRecord) => {
    setName(platform.name);
    setHref(platform.href);
    setDescription(platform.description);
    setEditingId(platform.id);
    setIsModalOpen(true);
  };

  const handleOpenAddModal = () => {
    setName('');
    setHref('');
    setDescription('');
    setLinkStatus('idle');
    setLinkFeedback('');
    setEditingId(null);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setName('');
    setHref('');
    setDescription('');
    setLinkStatus('idle');
    setLinkFeedback('');
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#07040a] text-white">
      <style>{`
        @keyframes drift-wave {
          0% { transform: translate3d(-8%, 0, 0) scale(1.04); }
          50% { transform: translate3d(4%, -2%, 0) scale(1.1); }
          100% { transform: translate3d(-8%, 0, 0) scale(1.04); }
        }
        @keyframes pulse-glow {
          0%, 100% { opacity: 0.45; }
          50% { opacity: 0.85; }
        }
        @keyframes float-particle {
          0% { transform: translateY(10vh); opacity: 0; }
          20% { opacity: 0.75; }
          100% { transform: translateY(-105vh); opacity: 0; }
        }
        @keyframes rotate-grid {
          0% { transform: perspective(500px) rotateX(68deg) translateY(0); }
          100% { transform: perspective(500px) rotateX(68deg) translateY(40px); }
        }
        @keyframes slide-in {
          0% { opacity: 0; transform: translateY(18px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes card-in {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes truck-route {
          0% { transform: translateX(-14vw); opacity: 0; }
          10% { opacity: 0.85; }
          90% { opacity: 0.85; }
          100% { transform: translateX(114vw); opacity: 0; }
        }
        @keyframes ship-route {
          0% { transform: translateX(112vw); opacity: 0; }
          10% { opacity: 0.8; }
          90% { opacity: 0.8; }
          100% { transform: translateX(-20vw); opacity: 0; }
        }
        @keyframes plane-route {
          0% { transform: translate3d(8vw, 112vh, 0) scale(1.15) rotate(-12deg); opacity: 0; }
          10% { opacity: 0.95; }
          100% { transform: translate3d(82vw, -20vh, 0) scale(1.55) rotate(-12deg); opacity: 0; }
        }
        @keyframes transport-blink {
          0%, 100% { filter: drop-shadow(0 0 6px rgba(248,113,113,0.6)); }
          50% { filter: drop-shadow(0 0 14px rgba(248,113,113,0.95)); }
        }
        @keyframes trailer-route {
          0% { transform: translateX(-25vw); opacity: 0; }
          12% { opacity: 0.75; }
          88% { opacity: 0.75; }
          100% { transform: translateX(120vw); opacity: 0; }
        }
        @keyframes forklift-route {
          0% { transform: translateX(110vw); opacity: 0; }
          10% { opacity: 0.85; }
          90% { opacity: 0.85; }
          100% { transform: translateX(-25vw); opacity: 0; }
        }
        @keyframes crane-pulse {
          0%, 100% { transform: translateY(0); opacity: 0.65; }
          50% { transform: translateY(-6px); opacity: 0.95; }
        }
        .animate-slide-in {
          animation: slide-in 0.8s ease-out both;
        }
      `}</style>

      <div className="pointer-events-none absolute inset-0">
        <div
          className="absolute -left-28 top-10 h-[32rem] w-[32rem] rounded-full bg-red-600/35 blur-[120px]"
          style={{ animation: 'pulse-glow 6s ease-in-out infinite' }}
        />
        <div
          className="absolute right-[-9rem] top-[20%] h-[36rem] w-[36rem] rounded-full bg-rose-500/30 blur-[120px]"
          style={{ animation: 'pulse-glow 8s ease-in-out infinite' }}
        />
        <div
          className="absolute left-1/2 top-[-25%] h-[36rem] w-[62rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-red-500/35 via-rose-500/25 to-orange-500/30 blur-[70px]"
          style={{ animation: 'drift-wave 14s ease-in-out infinite' }}
        />

        <div className="absolute inset-x-0 bottom-[-30%] h-[65%] opacity-40">
          <div
            className="h-full w-full bg-[linear-gradient(to_right,rgba(255,255,255,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.08)_1px,transparent_1px)] bg-[size:70px_70px]"
            style={{ animation: 'rotate-grid 8s linear infinite' }}
          />
        </div>

        {particles.map((particle) => (
          <span
            key={particle.id}
            className="absolute rounded-full bg-white/85"
            style={{
              left: particle.left,
              width: `${particle.size}px`,
              height: `${particle.size}px`,
              bottom: '-20px',
              boxShadow: '0 0 10px rgba(255,255,255,0.8)',
              animationName: 'float-particle',
              animationDuration: particle.duration,
              animationDelay: particle.delay,
              animationTimingFunction: 'linear',
              animationIterationCount: 'infinite',
            }}
          />
        ))}

        {/* Camion : gauche vers droite */}
        <div
          className="absolute bottom-[18%] left-0 text-red-300/90"
          style={{ animation: 'truck-route 16s linear infinite, transport-blink 2.5s ease-in-out infinite' }}
        >
          <svg width="250" height="100" viewBox="0 0 250 100" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="8" y="28" width="128" height="34" rx="6" stroke="currentColor" strokeWidth="4.2" />
            <path d="M136 36H178L198 52V62H136V36Z" stroke="currentColor" strokeWidth="4.2" />
            <circle cx="50" cy="74" r="11" stroke="currentColor" strokeWidth="4.2" />
            <circle cx="162" cy="74" r="11" stroke="currentColor" strokeWidth="4.2" />
          </svg>
        </div>

        {/* Bateau : droite vers gauche */}
        <div
          className="absolute bottom-[11%] right-0 text-rose-300/90"
          style={{ animation: 'ship-route 22s linear infinite, transport-blink 3s ease-in-out infinite' }}
        >
          <svg width="320" height="130" viewBox="0 0 320 130" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M20 80H300L258 104H62L20 80Z" stroke="currentColor" strokeWidth="4.2" />
            <rect x="108" y="42" width="70" height="30" rx="3" stroke="currentColor" strokeWidth="4.2" />
            <path d="M126 42V26H152V42" stroke="currentColor" strokeWidth="4.2" />
            <path d="M22 118C46 106 70 106 94 118C118 130 142 130 166 118C190 106 214 106 238 118C262 130 286 130 310 118" stroke="currentColor" strokeWidth="4.2" />
          </svg>
        </div>

        {/* Avion : bas vers haut */}
        <div
          className="absolute left-[8%] top-0 text-red-200/95"
          style={{ animation: 'plane-route 11s linear infinite, transport-blink 2.2s ease-in-out infinite' }}
        >
          <svg width="190" height="190" viewBox="0 0 190 190" xmlns="http://www.w3.org/2000/svg">
            <path
              d="M171 82L108 102L88 164L74 159L81 101L38 114L26 102L78 76L63 34L75 22L101 68L163 56L171 82Z"
              fill="currentColor"
              fillOpacity="0.9"
            />
          </svg>
        </div>

        {/* Remorque : tres large */}
        <div
          className="absolute bottom-[24%] left-0 text-red-200/70"
          style={{ animation: 'trailer-route 28s linear infinite, transport-blink 3.6s ease-in-out infinite' }}
        >
          <svg width="460" height="138" viewBox="0 0 460 138" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="12" y="36" width="274" height="56" rx="8" stroke="currentColor" strokeWidth="4.2" />
            <rect x="290" y="54" width="58" height="38" rx="5" stroke="currentColor" strokeWidth="4.2" />
            <path d="M348 72H404L426 88V96H348V72Z" stroke="currentColor" strokeWidth="4.2" />
            <circle cx="86" cy="104" r="13" stroke="currentColor" strokeWidth="4.2" />
            <circle cx="226" cy="104" r="13" stroke="currentColor" strokeWidth="4.2" />
            <circle cx="386" cy="104" r="13" stroke="currentColor" strokeWidth="4.2" />
          </svg>
        </div>

        {/* Forklift */}
        <div
          className="absolute bottom-[8%] right-0 text-rose-200/85"
          style={{ animation: 'forklift-route 18s linear infinite, transport-blink 2.8s ease-in-out infinite' }}
        >
          <svg width="250" height="148" viewBox="0 0 250 148" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="40" y="58" width="98" height="40" rx="6" stroke="currentColor" strokeWidth="4.2" />
            <path d="M138 58H170V102H138" stroke="currentColor" strokeWidth="4.2" />
            <path d="M170 32V118" stroke="currentColor" strokeWidth="4.2" />
            <path d="M186 32V118" stroke="currentColor" strokeWidth="4.2" />
            <path d="M186 114H236" stroke="currentColor" strokeWidth="4.2" />
            <circle cx="70" cy="110" r="13" stroke="currentColor" strokeWidth="4.2" />
            <circle cx="124" cy="110" r="13" stroke="currentColor" strokeWidth="4.2" />
          </svg>
        </div>

        {/* Grues */}
        <div
          className="absolute left-[5%] top-[16%] text-red-200/60"
          style={{ animation: 'crane-pulse 4s ease-in-out infinite, transport-blink 3s ease-in-out infinite' }}
        >
          <svg width="280" height="280" viewBox="0 0 280 280" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M54 250V44H78V250" stroke="currentColor" strokeWidth="4.2" />
            <path d="M54 62H214" stroke="currentColor" strokeWidth="4.2" />
            <path d="M184 62V126" stroke="currentColor" strokeWidth="4.2" />
            <path d="M170 126H198" stroke="currentColor" strokeWidth="4.2" />
            <path d="M46 250H86" stroke="currentColor" strokeWidth="4.2" />
          </svg>
        </div>
        <div
          className="absolute right-[6%] top-[22%] text-rose-200/55"
          style={{ animation: 'crane-pulse 5.3s ease-in-out infinite, transport-blink 3.4s ease-in-out infinite' }}
        >
          <svg width="240" height="240" viewBox="0 0 240 240" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M50 216V34H72V216" stroke="currentColor" strokeWidth="4" />
            <path d="M50 48H194" stroke="currentColor" strokeWidth="4" />
            <path d="M154 48V108" stroke="currentColor" strokeWidth="4" />
            <path d="M142 108H166" stroke="currentColor" strokeWidth="4" />
            <path d="M42 216H80" stroke="currentColor" strokeWidth="4" />
          </svg>
        </div>
      </div>

      <section className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-12 sm:px-8">
        <header className="animate-slide-in">
          <div className="mt-2 flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="text-3xl font-semibold leading-tight sm:text-5xl">
                Bienvenue sur le hub
                <span className="block bg-gradient-to-r from-red-400 via-rose-300 to-orange-300 bg-clip-text text-transparent">
                  Shipping GL
                </span>
              </h1>
              <p className="mt-4 max-w-2xl text-sm text-slate-300 sm:text-base">
                Une vitrine futuriste pour acceder rapidement aux plateformes metier, avec une experience fluide et
                immersive.
              </p>
            </div>
            <img src={logo} alt="Logo Shipping GL" className="h-24 w-auto sm:h-32" />
          </div>
        </header>

        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {platforms.map((platform, index) => (
            <div
              key={`${platform.name}-${index}`}
              className="group relative flex min-h-[205px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-xl transition duration-500 hover:z-20 hover:scale-[1.14] hover:border-white/30"
              style={{ animation: `card-in 0.75s ease-out ${0.1 + index * 0.1}s both` }}
            >
              <div
                className={`absolute -right-10 -top-10 h-36 w-36 rounded-full bg-gradient-to-br ${platform.accent} opacity-30 blur-2xl transition duration-500 group-hover:opacity-55`}
              />
              <p className="text-xs uppercase tracking-[0.24em] text-slate-300">Plateforme</p>
              <h2 className="mt-2 text-lg font-semibold text-white">{platform.name}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">{platform.description}</p>
              <div className="mt-auto flex items-center justify-between gap-3 pt-6">
                <a
                  href={platform.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 text-sm font-medium text-white"
                >
                  Ouvrir maintenant
                  <span className={`h-2 w-2 rounded-full bg-white ${platform.ring} shadow-lg`} />
                </a>
                <div className="z-10 flex items-center gap-3 text-white/85">
                  <button
                    type="button"
                    onClick={() => handleStartEdit(platform)}
                    title="Modifier"
                    aria-label="Modifier"
                    className="transition hover:scale-110 hover:text-white"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M4 20H8L18.5 9.5C19.3284 8.67157 19.3284 7.32843 18.5 6.5V6.5C17.6716 5.67157 16.3284 5.67157 15.5 6.5L5 17V20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePlatform(platform.id)}
                    title="Retirer"
                    aria-label="Retirer"
                    className="transition hover:scale-110 hover:text-red-200"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M4 7H20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                      <path d="M9 11V17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                      <path d="M15 11V17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                      <path d="M6 7L7 19C7.1 20.1 8 21 9.1 21H14.9C16 21 16.9 20.1 17 19L18 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                      <path d="M9 7V5C9 3.9 9.9 3 11 3H13C14.1 3 15 3.9 15 5V7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                    </svg>
                  </button>
                </div>
              </div>
              <div className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/5 transition group-hover:ring-white/20" />
            </div>
          ))}

          <button
            type="button"
            onClick={handleOpenAddModal}
            className="group relative flex min-h-[205px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-red-300/40 bg-white/[0.03] p-4 backdrop-blur-xl transition duration-500 hover:z-20 hover:scale-[1.14] hover:border-red-200/80"
            style={{ animation: `card-in 0.75s ease-out ${0.1 + platforms.length * 0.1}s both` }}
          >
            <span className="text-6xl font-light text-red-200 transition duration-300 group-hover:scale-110">+</span>
            <span className="mt-2 text-xs lowercase tracking-[0.08em] text-red-100">ajouter une plateforme</span>
          </button>
        </div>

        <footer className="mt-auto flex items-center justify-between pt-14 text-xs uppercase tracking-[0.22em] text-slate-400">
          <span>Shipping GL Command Center</span>
          <span>Developpe par Deon Mass</span>
        </footer>
      </section>

      {isModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 backdrop-blur-md">
          <form
            onSubmit={handleAddPlatform}
            className="w-full max-w-lg rounded-2xl border border-red-200/20 bg-[#12060d]/90 p-6 shadow-[0_0_40px_rgba(248,113,113,0.2)] backdrop-blur-2xl"
          >
            <h2 className="text-xl font-semibold text-white">
              {editingId === null ? 'Nouvelle plateforme' : 'Modifier la plateforme'}
            </h2>
            <p className="mt-1 text-sm text-red-100/80">
              Renseigne le nom, le lien et la description pour ajouter une nouvelle destination.
            </p>

            <label className="mt-5 block text-sm text-red-100" htmlFor="platform-name">
              Nom
            </label>
            <input
              id="platform-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-red-200/20 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-red-300/70"
            />

            <label className="mt-4 block text-sm text-red-100" htmlFor="platform-link">
              Lien
            </label>
            <input
              id="platform-link"
              value={href}
              onChange={(event) => setHref(event.target.value)}
              placeholder="https://..."
              required
              className="mt-1 w-full rounded-lg border border-red-200/20 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-red-300/70"
            />
            <div className="mt-2 min-h-5 text-xs">
              {linkStatus === 'checking' ? (
                <span className="inline-flex items-center gap-2 text-amber-200">
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border border-amber-200/50 border-t-amber-100" />
                  Verification en cours...
                </span>
              ) : null}
              {linkStatus === 'valid' ? <span className="text-emerald-300">{linkFeedback}</span> : null}
              {linkStatus === 'invalid' || linkStatus === 'duplicate' ? (
                <span className="text-rose-200">{linkFeedback}</span>
              ) : null}
            </div>

            <label className="mt-4 block text-sm text-red-100" htmlFor="platform-description">
              Description
            </label>
            <textarea
              id="platform-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              required
              className="mt-1 w-full resize-none rounded-lg border border-red-200/20 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-red-300/70"
            />

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={handleCloseModal}
                className="rounded-lg border border-white/20 px-4 py-2 text-sm text-white/90 transition hover:bg-white/10"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={linkStatus !== 'valid' || isSaving}
                className="rounded-lg bg-gradient-to-r from-red-500 to-rose-500 px-4 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSaving ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="h-4 w-4 animate-spin rounded-full border border-white/50 border-t-white" />
                    {editingId === null ? 'Enregistrement...' : 'Mise a jour...'}
                  </span>
                ) : (
                  <span>{editingId === null ? 'Enregistrer' : 'Mettre a jour'}</span>
                )}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </main>
  );
}
