const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Prevents Windows MAX_PATH failures in CMake/Ninja when compiling deeply nested
 * React Native New Architecture codegen object files (e.g. safeareacontext).
 */
module.exports = function withCmakeShortPaths(config) {
  return withAppBuildGradle(config, (modConfig) => {
    let contents = modConfig.modResults.contents;

    if (!contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      const argSnippet = [
        '        externalNativeBuild {',
        '            cmake {',
        '                arguments "-DCMAKE_OBJECT_PATH_MAX=230"',
        '            }',
        '        }',
      ].join('\n');

      contents = contents.replace(/defaultConfig\s*\{/, (match) => `${match}\n${argSnippet}`);
    }

    if (!contents.includes('buildStagingDirectory')) {
      const stagingSnippet = [
        '    externalNativeBuild {',
        '        cmake {',
        "            if (System.getProperty('os.name').toLowerCase().contains('windows')) {",
        '                buildStagingDirectory file("${rootProject.projectDir}/../.cxx")',
        '            }',
        '        }',
        '    }',
      ].join('\n');

      contents = contents.replace(/^android\s*\{/m, (match) => `${match}\n${stagingSnippet}`);
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });
};
