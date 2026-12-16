export default {
    preset: 'ts-jest/presets/default-esm',
    testEnvironment: 'node',
    rootDir: '.',
    roots: ['<rootDir>/src', '<rootDir>/__tests__'],
    modulePaths: ['<rootDir>/src'],
    moduleDirectories: ['node_modules', 'src'],
    extensionsToTreatAsEsm: ['.ts'],
    setupFiles: ['<rootDir>/jest.setup.js'],
    moduleNameMapper: {
        // "@/x/y.js" -> src/x/y   (path alias used throughout the project)
        '^@/(.*?)(\\.js)?$': '<rootDir>/src/$1',
        '^(\\.{1,2}/.*)\\.js$': '$1',
    },
    transform: {
        '^.+\\.ts$': [
            'ts-jest',
            {
                useESM: true,
                diagnostics: false,
            },
        ],
    },
    // Only *.test.ts / *.spec.ts files are tests (helpers can live in __tests__/helpers).
    testRegex: '(\\.|/)(test|spec)\\.ts$',
};
