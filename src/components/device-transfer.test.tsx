import {render,screen,waitFor,cleanup} from '@testing-library/react';
import {it,expect,vi,afterEach,beforeEach} from 'vitest';
import {DeviceTransfer} from './device-transfer';
import {setGatewayAuthSnapshot} from '@/lib/edge-openapi';
const state=vi.hoisted(()=>({session:{data:{accountSubject:'person'},status:'authenticated'},tenant:{tenantId:'tenant'},transport:{accessToken:'token',tokenKind:'tenant_session',switching:false},load:vi.fn(),create:vi.fn()}));
vi.mock('next-auth/react',()=>({useSession:()=>state.session}));
vi.mock('@/lib/tenant-context',()=>({useTenant:()=>state.tenant}));
vi.mock('@/components/tenant-session-context',()=>({useTenantSession:()=>state.transport}));
vi.mock('@/lib/device-transfer/client',()=>({loadTransferSession:state.load,createTransferClient:state.create}));
vi.mock('sea-device-link-ui',()=>({ReceiverFlow:()=> <p>Receiver ready</p>,SenderFlow:()=> <p>Sender ready</p>}));
beforeEach(()=>{state.transport.switching=false;state.transport.tokenKind='tenant_session';state.tenant.tenantId='tenant';state.load.mockReset();state.create.mockReset();setGatewayAuthSnapshot({mode:'oidc',accessToken:'token',apiKey:null,tenantId:'tenant',tokenKind:'tenant_session'});});
afterEach(cleanup);
it('shows explicit unavailable configuration instead of creating an identity',async()=>{state.load.mockRejectedValue(Error('not configured'));render(<DeviceTransfer/>);expect(await screen.findByText(/Device transfer is unavailable/)).toBeInTheDocument();expect(state.create).not.toHaveBeenCalled();});
it('refuses API-key and switching contexts before loading transfer state',()=>{state.transport.tokenKind='api_key';render(<DeviceTransfer/>);expect(screen.getByText(/Select an authorized scope/)).toBeInTheDocument();expect(state.load).not.toHaveBeenCalled();});
it('invalidates pending work immediately when the tenant changes and disposes the old client',async()=>{
 const dispose=vi.fn();state.load.mockResolvedValue({});state.create.mockReturnValue({adapters:{},saved:async()=>null,dispose});const view=render(<DeviceTransfer/>);await screen.findByText('Receiver ready');const person=state.load.mock.calls[0][0];expect(person.current()).toBe(true);
 setGatewayAuthSnapshot({mode:'oidc',accessToken:null,apiKey:null,tenantId:'other',tokenKind:'none'});expect(person.current()).toBe(false);
 state.transport.switching=true;view.rerender(<DeviceTransfer/>);await waitFor(()=>expect(dispose).toHaveBeenCalledTimes(1));expect(screen.getByText(/Select an authorized scope/)).toBeInTheDocument();
});
