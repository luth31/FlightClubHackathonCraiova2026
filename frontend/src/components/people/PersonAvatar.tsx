import {useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent} from 'react';
import {createPortal} from 'react-dom';
import {Building2, Mail, UserRound, X} from 'lucide-react';
import {date, initials, roleLabel} from '@/utils/format';
import {usePersonDirectory, type Person} from './PersonDirectory';
import './person-avatar.css';

const availabilityLabels: Record<string, string> = {
  available: 'Disponibil', away: 'În concediu', inactive: 'Cont inactiv',
};
const focusable = 'button:not([disabled]), a[href]';

export function PersonAvatar({userId, name, person, referenceDate, className = 'avatar', style}: {
  userId?: string;
  name: string;
  person?: Person;
  referenceDate?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const directory = usePersonDirectory();
  // Audit entries can contain names rather than IDs. Ambiguous names stay unresolved.
  const matches = directory.data?.items.filter(item => userId ? item.id === userId : item.name === name);
  const profile = person || (matches?.length === 1 ? matches[0] : undefined);
  const status = profile ? (profile.active ? profile.availability : 'inactive') : 'unknown';
  const statusLabel = availabilityLabels[status] || 'Status necunoscut';
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const suppressFocus = useRef(false);
  const id = useId();

  function clearTimer() {
    clearTimeout(timer.current);
  }
  function show() {
    clearTimer();
    setOpen(true);
  }
  const close = useCallback((restoreFocus = false) => {
    clearTimeout(timer.current);
    setOpen(false);
    if (restoreFocus) {
      suppressFocus.current = true;
      trigger.current?.focus({preventScroll: true});
      suppressFocus.current = false;
    }
  }, []);
  function scheduleClose() {
    clearTimer();
    timer.current = setTimeout(() => {
      const active = document.activeElement;
      if (!card.current?.contains(active) && active !== trigger.current) setOpen(false);
    }, 250);
  }
  function blur(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (next !== trigger.current && !card.current?.contains(next)) close();
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    if (!open || !card.current || !trigger.current) return;
    const panel = card.current;
    const anchor = trigger.current;
    function position() {
      const bounds = anchor.getBoundingClientRect();
      const margin = 12;
      const gap = 10;
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const below = bounds.bottom + gap;
      const top = below + height <= window.innerHeight - margin ? below : bounds.top - gap - height;
      panel.style.left = `${Math.max(margin, Math.min(bounds.left, window.innerWidth - width - margin))}px`;
      panel.style.top = `${Math.max(margin, Math.min(top, window.innerHeight - height - margin))}px`;
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(panel);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!card.current?.contains(target) && !trigger.current?.contains(target)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close(!!card.current?.contains(document.activeElement));
    }
    // Opening another person's card dismisses this one, including on keyboard focus.
    function otherCard(event: Event) {
      if ((event as CustomEvent<string>).detail !== id) close();
    }
    document.dispatchEvent(new CustomEvent('person-card-open', {detail: id}));
    document.addEventListener('person-card-open', otherCard);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    window.addEventListener('hashchange', outsideRoute);
    function outsideRoute() { close(); }
    return () => {
      document.removeEventListener('person-card-open', otherCard);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape, true);
      window.removeEventListener('hashchange', outsideRoute);
    };
  }, [open, id, close]);

  return <>
    <button
      ref={trigger}
      type="button"
      className={`person-avatar-trigger ${className}`}
      style={style}
      aria-label={`Vezi profilul: ${name}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      onPointerEnter={event => {
        if (event.pointerType === 'touch') return;
        clearTimer();
        timer.current = setTimeout(() => setOpen(true), 180);
      }}
      onPointerLeave={scheduleClose}
      onFocus={() => { if (!suppressFocus.current) show(); }}
      onBlur={blur}
      onClick={event => { event.stopPropagation(); show(); }}
      onKeyDown={event => {
        if (event.key === 'Tab' && open && !event.shiftKey) {
          const first = card.current?.querySelector<HTMLElement>(focusable);
          if (first) { event.preventDefault(); first.focus(); }
        }
      }}
    >
      {initials(name)}
      {profile && <span className={`person-presence person-presence-${status}`} aria-hidden="true"/>}
    </button>
    {open && createPortal(
      <div
        ref={card}
        id={id}
        className="person-profile"
        role="dialog"
        aria-label={`Profil: ${profile?.name || name}`}
        onPointerEnter={clearTimer}
        onPointerLeave={scheduleClose}
        onFocus={clearTimer}
        onBlur={blur}
        onKeyDown={event => {
          if (event.key !== 'Tab') return;
          const controls = card.current?.querySelectorAll<HTMLElement>(focusable);
          if (!controls?.length) return;
          if (event.shiftKey && document.activeElement === controls[0]) {
            event.preventDefault();
            trigger.current?.focus();
          } else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) {
            // Resume the page's natural tab order after the avatar.
            close(true);
          }
        }}
      >
        <button type="button" className="person-profile-close" aria-label="Închide profilul" onClick={() => close(true)}><X size={17}/></button>
        <div className="person-profile-header">
          <span className="person-profile-avatar" aria-hidden="true">{initials(profile?.name || name)}</span>
          <div>
            <h2>{profile?.name || name}</h2>
            {profile && <p>{roleLabel[profile.job_title] || profile.job_title || roleLabel[profile.role] || profile.role}</p>}
            <span className={`person-profile-status person-profile-status-${status}`}><i aria-hidden="true"/>{statusLabel}</span>
          </div>
        </div>
        {profile ? <>
          <dl className="person-profile-details">
            <div><dt><Mail size={16}/>Email</dt><dd>{profile.email ? <a href={`mailto:${profile.email}`}>{profile.email}</a> : 'Nespecificat'}</dd></div>
            <div><dt><Building2 size={16}/>Departament</dt><dd>{profile.department || 'Nespecificat'}</dd></div>
            <div><dt><UserRound size={16}/>Manager</dt><dd>{profile.manager_name || 'Nespecificat'}</dd></div>
          </dl>
          <div className="person-profile-footer">
            {profile.email && <a className="person-profile-email" href={`mailto:${profile.email}`}><Mail size={15}/>Trimite email</a>}
            {(referenceDate || directory.data?.reference_date) && <small>Disponibilitate la {date(referenceDate || directory.data?.reference_date)}</small>}
          </div>
        </> : <div className="person-profile-message" role="status">
          {directory.error ? <>Profilul nu a putut fi încărcat.<button type="button" onClick={directory.refresh}>Încearcă din nou</button></> : !directory.data ? 'Se încarcă profilul…' : 'Informațiile acestei persoane nu sunt disponibile în directorul echipei.'}
        </div>}
      </div>, document.body,
    )}
  </>;
}
