import { forwardRef, useCallback } from 'react';
import {
  Link as RRLink,
  NavLink as RRNavLink,
  useNavigate as useRRNavigate,
  useParams,
  type LinkProps,
  type NavigateOptions,
  type NavLinkProps,
  type To,
} from 'react-router-dom';

/**
 * Project-aware routing. Inside a project every page links with paths like
 * "/experiments/Exp-04"; these helpers prefix them with "/p/<project>" so the
 * same views (and the activity/AI links stored on the server) work in any
 * project. Paths that are already global ("/projects", "/p/…") pass through.
 */
const GLOBAL = /^\/(projects\b|p\/)/;

export function useProjectBase() {
  const { pid } = useParams();
  return pid ? `/p/${pid}` : '';
}

export function resolveProjectPath(base: string, to: To): To {
  if (typeof to !== 'string' || !base || !to.startsWith('/') || GLOBAL.test(to)) return to;
  return to === '/' ? base : `${base}${to}`;
}

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(props, ref) {
  const base = useProjectBase();
  return <RRLink ref={ref} {...props} to={resolveProjectPath(base, props.to)} />;
});

export const NavLink = forwardRef<HTMLAnchorElement, NavLinkProps>(function NavLink(props, ref) {
  const base = useProjectBase();
  return <RRNavLink ref={ref} {...props} to={resolveProjectPath(base, props.to)} />;
});

export function useNavigate() {
  const navigate = useRRNavigate();
  const base = useProjectBase();
  return useCallback(
    (to: To | number, options?: NavigateOptions) =>
      typeof to === 'number' ? navigate(to) : navigate(resolveProjectPath(base, to), options),
    [navigate, base],
  );
}
