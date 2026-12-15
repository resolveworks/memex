import { error } from '@sveltejs/kit';
import type { Type } from 'typebox';
import { ParseError, Value } from 'typebox/value';

export async function readBody<T extends Type.TObject>(request: Request, schema: T) {
	try {
		return Value.Parse(schema, await request.json());
	} catch (cause) {
		if (cause instanceof SyntaxError) error(400, 'Expected a JSON body.');
		if (cause instanceof ParseError) {
			const [issue] = cause.cause.errors;
			error(400, `Request body${issue.instancePath} ${issue.message}.`);
		}
		throw cause;
	}
}
