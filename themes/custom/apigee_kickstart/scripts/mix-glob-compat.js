'use strict';

/**
 * Compatibility wrapper allowing laravel-mix@6.0.49 to run with glob@14+.
 *
 * laravel-mix calls util.promisify(require('glob')) in FileGlob.js and
 * FileCollection.js, which throws ERR_INVALID_ARG_TYPE on glob@9+ because
 * require('glob') returns an exports object rather than a callback function.
 * When preloaded via NODE_OPTIONS, this adapts require('glob') only for
 * laravel-mix callers while leaving the real module intact elsewhere.
 */

const Module = require('module');
const path = require('path');
const { promisify } = require('util');

const LARAVEL_MIX_SEGMENT = `${path.sep}node_modules${path.sep}laravel-mix${path.sep}`;
const PRELOAD_FLAG = '--require=./scripts/mix-glob-compat.js';

function wrapGlobForLaravelMix(realGlob) {
  if (typeof realGlob === 'function' || typeof realGlob?.glob !== 'function') {
    return realGlob;
  }

  function compatGlob(pattern, options, callback) {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    const promise = realGlob.glob(pattern, options);
    if (typeof callback === 'function') {
      promise.then((matches) => callback(null, matches), (err) => callback(err));
      return undefined;
    }
    return promise;
  }

  compatGlob[promisify.custom] = (pattern, options) => realGlob.glob(pattern, options);
  return Object.assign(compatGlob, realGlob);
}

if (require.main === module) {
  const existing = process.env.NODE_OPTIONS || '';
  if (!existing.split(/\s+/).includes(PRELOAD_FLAG)) {
    process.env.NODE_OPTIONS = existing ? `${existing} ${PRELOAD_FLAG}` : PRELOAD_FLAG;
  }
  require('laravel-mix/bin/cli');
} else {
  const originalLoad = Module._load;
  let cachedCompatGlob;
  Module._load = function patchedLoad(request, parent, isMain) {
    const loaded = originalLoad.call(this, request, parent, isMain);
    if (
      request === 'glob' &&
      parent &&
      typeof parent.filename === 'string' &&
      parent.filename.includes(LARAVEL_MIX_SEGMENT)
    ) {
      if (!cachedCompatGlob || cachedCompatGlob.glob !== loaded?.glob) {
        cachedCompatGlob = wrapGlobForLaravelMix(loaded);
      }
      return cachedCompatGlob;
    }
    return loaded;
  };
}
