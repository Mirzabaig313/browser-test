// The same for both programs: draws pictures as fast as possible, never more than two ahead of the graphics card, then tells how it went.

// WebGL has no promise for the end of its work, only a fence to look at. A message is the fastest way to look again.
const channel = new MessageChannel(), looks = [];
channel.port1.onmessage = () => looks.shift()();
const turn = () => new Promise( ( r ) => { looks.push( r ); channel.port2.postMessage( 0 ); } );
export async function fence( gl ) {
	const s = gl.fenceSync( gl.SYNC_GPU_COMMANDS_COMPLETE, 0 );
	gl.flush();
	do await turn(); while ( gl.clientWaitSync( s, 0, 0 ) === gl.TIMEOUT_EXPIRED );
	gl.deleteSync( s );
}

/** `ended()` gives a promise for the end of all work so far. */
export async function measure( { canvas, draw, ended, pictures = 300, warm = 30, last = 60, more = {} } ) {
	draw( 0 );
	await ended();
	const first = performance.now(), costs = [];
	let before = Promise.resolve();
	// The first pictures make pipelines: not counted.
	for ( let i = 1; i <= warm; i ++ ) { draw( i ); await ended(); }
	const begun = performance.now();
	for ( let i = 1; i <= pictures; i ++ ) {
		const a = performance.now();
		draw( warm + i );
		costs.push( performance.now() - a );
		const now = ended();
		await before;
		before = now;
	}
	await before;
	const took = performance.now() - begun;
	costs.sort( ( a, b ) => a - b );
	// The picture to compare: always the same moment of the scene. A canvas can be read only in the task that drew it.
	draw( last );
	const picture = canvas.toDataURL?.( 'image/png' );
	await ended();
	globalThis.done = { firstPicture: Math.round( first ), perSecond: + ( pictures / took * 1000 ).toFixed( 1 ), scriptMs: + costs[ costs.length >> 1 ].toFixed( 2 ), ...more, picture };
}
export async function run( { renderer, ...o } ) {
	await renderer.init?.();
	const gl = renderer.isWebGPURenderer ? null : renderer.getContext();
	await measure( { canvas: renderer.domElement, ended: gl ? () => fence( gl ) : () => renderer.backend.device.queue.onSubmittedWorkDone(), ...o } );
}
