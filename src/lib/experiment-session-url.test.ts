// @vitest-environment node
import {afterEach,test,expect,vi} from 'vitest';
import {experimentSessionUrl} from './experiment-session-url';
afterEach(()=>vi.unstubAllEnvs());
test('session route stays native by default and requires the explicit public switch',()=>{
 vi.stubEnv('NEXT_PUBLIC_PORTAL_SESSION_MEASUREMENTS_ENABLED','0');
 expect(experimentSessionUrl('https://gateway.example/auth/scoped-session',undefined)).toBe('https://gateway.example/auth/scoped-session');
 vi.stubEnv('NEXT_PUBLIC_PORTAL_SESSION_MEASUREMENTS_ENABLED','1');
 expect(experimentSessionUrl('https://gateway.example/auth/scoped-session',undefined)).toBe('/api/experiments/session/scoped');
 expect(experimentSessionUrl('https://gateway.example/auth/network-session',undefined)).toBe('/api/experiments/session/network');
 expect(()=>experimentSessionUrl('https://gateway.example/auth/scoped-session?target=x',undefined)).toThrow();
});
