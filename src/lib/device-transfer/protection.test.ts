import {it,expect,vi,afterEach} from 'vitest';
import {prepareProtection,unlockProtection} from './protection';
afterEach(()=>vi.unstubAllGlobals());
it('refuses unsupported protection with no storage fallback',async()=>{vi.stubGlobal('isSecureContext',false);await expect(prepareProtection(new AbortController().signal)).rejects.toThrow('Local protection unavailable');});
it('refuses another RP before prompting for a passkey',async()=>{const get=vi.fn();vi.stubGlobal('navigator',{credentials:{get}});await expect(unlockProtection({rpId:'different.example',credentialId:'YQ',salt:'Yg'},new AbortController().signal)).rejects.toThrow();expect(get).not.toHaveBeenCalled();});
it('fails when both creation and assertion lack PRF output',async()=>{vi.stubGlobal('isSecureContext',true);const credential={type:'public-key',rawId:new Uint8Array([1]).buffer,getClientExtensionResults:()=>({})},create=vi.fn().mockResolvedValue(credential),get=vi.fn().mockResolvedValue(credential);vi.stubGlobal('navigator',{locks:{},credentials:{create,get}});await expect(prepareProtection(new AbortController().signal)).rejects.toThrow();expect(get).toHaveBeenCalledTimes(1);});
