import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TenantSessionProvider, type TenantSessionValue } from '@/components/tenant-session-context';
import { validateAssignedRecipe } from '@/lib/conductor-client';
import { ConductorRecipe } from './conductor-recipe';
import type { RecipeValidation } from '@/lib/conductor-validation';
vi.mock('@/lib/conductor-client', () => ({ validateAssignedRecipe: vi.fn(), readAssignedModels: vi.fn(), readAssignedConductor: vi.fn() }));
const tenant: TenantSessionValue = { tokenKind: 'tenant_session', accessToken: 'token', switching: false, switchError: null };
const accepted: RecipeValidation = { schema: 'hypermesh.conductor.recipe-validation.v1', valid: true, field: '' };
function view(value=tenant) { return <TenantSessionProvider value={value}><ConductorRecipe /></TenantSessionProvider>; }
function fill() { for (const tier of ['cheap','frontier']) fireEvent.change(within(screen.getByRole('group',{name: `${tier} tier`})).getByLabelText('Model ID'), {target:{value:`${tier}-model`}}); }
beforeEach(() => { vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_READ_ENABLED','true'); vi.mocked(validateAssignedRecipe).mockResolvedValue(accepted); });
afterEach(() => {cleanup();vi.unstubAllEnvs();vi.clearAllMocks();});
it('defaults off and requires reactive tenant authority', () => {
 vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_READ_ENABLED','');const page=render(view());expect(screen.queryByText('Validate with assigned Conductor')).toBeNull();
 vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_READ_ENABLED','true');page.rerender(view({...tenant,accessToken:null}));expect(screen.getByText('Validate with assigned Conductor')).toBeDisabled();expect(validateAssignedRecipe).not.toHaveBeenCalled();
});
it('submits only after an explicit action and preserves draft fields', async () => {
 render(view());fill();expect(validateAssignedRecipe).not.toHaveBeenCalled();fireEvent.click(screen.getByText('Validate with assigned Conductor'));
 expect(await screen.findByRole('status')).toHaveTextContent('Nothing was saved or reloaded');
 const body=JSON.parse(vi.mocked(validateAssignedRecipe).mock.calls[0][1]);expect(body.cheap.model).toBe('cheap-model');
 expect(within(screen.getByRole('group',{name:'cheap tier'})).getByLabelText('Model ID')).toHaveValue('cheap-model');
});
it('places fixed runtime refusals next to the affected field', async () => {
 vi.mocked(validateAssignedRecipe).mockResolvedValue({...accepted,valid:false,field:'cheap-capabilities'});
 render(view());fill();fireEvent.click(screen.getByText('Validate with assigned Conductor'));
 expect(await screen.findByRole('alert')).toHaveTextContent('cannot verify all required capabilities');
 expect(screen.getByRole('group',{name:'Required capabilities for cheap'})).toHaveAttribute('aria-invalid','true');
});
it.each(['edit','authority','unmount'] as const)('discards pending validation after %s', async action => {
 let finish!: (result:RecipeValidation)=>void;vi.mocked(validateAssignedRecipe).mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
 const page=render(view());fill();fireEvent.click(screen.getByText('Validate with assigned Conductor'));const signal=vi.mocked(validateAssignedRecipe).mock.calls[0][0];
 if(action==='edit') fireEvent.change(within(screen.getByRole('group',{name:'cheap tier'})).getByLabelText('Model ID'),{target:{value:'new-edit'}});
 if(action==='authority') page.rerender(view({...tenant,accessToken:'renewed'}));
 if(action==='unmount') page.unmount();
 expect(signal.aborted).toBe(true);await act(async()=>finish(accepted));expect(screen.queryByText(/Draft accepted/)).toBeNull();
});
it('keeps errors private and draft edits intact on transport failure', async () => {
 vi.mocked(validateAssignedRecipe).mockRejectedValue(Error('private-token'));render(view());fill();fireEvent.click(screen.getByText('Validate with assigned Conductor'));
 expect(await screen.findByRole('status')).toHaveTextContent('validation is unavailable');expect(screen.getByRole('status')).not.toHaveTextContent('private-token');
 expect(within(screen.getByRole('group',{name:'cheap tier'})).getByLabelText('Model ID')).toHaveValue('cheap-model');
});
it('download cancels a pending validation without leaving the action busy', async () => {
 let finish!: (result:RecipeValidation)=>void;vi.mocked(validateAssignedRecipe).mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
 vi.stubGlobal('URL',class extends URL {static createObjectURL(){return 'blob:test';} static revokeObjectURL(){}});
 const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 try {
  render(view());fill();fireEvent.click(screen.getByText('Validate with assigned Conductor'));
  fireEvent.click(screen.getByText('Download recipe'));
  expect(vi.mocked(validateAssignedRecipe).mock.calls[0][0].aborted).toBe(true);
  expect(screen.getByText('Validate with assigned Conductor')).toBeEnabled();
  await act(async()=>finish(accepted));expect(screen.queryByText(/Draft accepted/)).toBeNull();
 } finally {click.mockRestore();vi.unstubAllGlobals();}
});
it.each(['cheap', 'frontier'] as const)('routes an omitted %s tier refusal to the editable selection and preserves its draft', async tier => {
 vi.mocked(validateAssignedRecipe).mockResolvedValue({ ...accepted, valid: false, field: `${tier}-model` });
 render(view()); fill();
 const field = within(screen.getByRole('group', { name: `${tier} tier` })).getByLabelText('Model ID');
 const include = screen.getByLabelText(`Include ${tier} tier`);
 fireEvent.click(include); expect(field).toBeDisabled();
 fireEvent.click(screen.getByText('Validate with assigned Conductor'));
 const alert = await screen.findByRole('alert');
 expect(alert).toHaveTextContent(`requires the ${tier} tier`);
 const selection = screen.getByRole('group', { name: 'Included tiers' });
 expect(selection).toHaveAttribute('aria-invalid', 'true');
 expect(selection.getAttribute('aria-describedby')).toContain(alert.id);
 expect(field).not.toHaveAttribute('aria-invalid', 'true');
 expect(include).toBeEnabled();
 fireEvent.click(include); expect(screen.queryByRole('alert')).toBeNull();
 expect(field).toBeEnabled(); expect(field).toHaveValue(`${tier}-model`);
});
