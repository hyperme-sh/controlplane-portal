import {nightlyApi} from '@/lib/nightly-api';
import {withNightlyRequest} from '@/lib/nightly-run';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=withNightlyRequest((request:Request)=>nightlyApi(request));
export const POST=GET;
