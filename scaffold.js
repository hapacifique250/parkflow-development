import fs from 'node:fs';
import path from 'node:path';

const moduleName = process.argv[2];

if (!moduleName) {
    console.error("❌ Please provide a module name. Usage: npm run gen:module <name>");
    process.exit(1);
}

// Convert plural to singular for file names
const singularName = moduleName.endsWith('s') ? moduleName.slice(0, -1) : moduleName;
const capitalizedSingular = singularName.charAt(0).toUpperCase() + singularName.slice(1);

const source = path.join(process.cwd(), 'src/modules/_blueprint');
const destination = path.join(process.cwd(), 'src/modules', moduleName); // folder stays plural

// 1. Create the new directory
if (fs.existsSync(destination)) {
    console.error(`❌ Module "${moduleName}" already exists.`);
    process.exit(1);
}

fs.mkdirSync(destination, { recursive: true });

// 2. Read blueprint files
const files = fs.readdirSync(source);

files.forEach(file => {
    if (file === 'README.md') return; // Skip the template readme

    const sourcePath = path.join(source, file);

    // Rename _blueprint.routes.ts -> invoice.routes.ts (singular)
    const newFileName = file.replace('_blueprint', singularName);
    const destPath = path.join(destination, newFileName);

    let content = fs.readFileSync(sourcePath, 'utf8');

    // 3. Replace text
    // Blueprint -> Invoice (capitalized singular)
    content = content.replace(/Blueprint/g, capitalizedSingular);
    // _blueprint -> invoice (lowercase singular)
    content = content.replace(/_blueprint/g, singularName);

    fs.writeFileSync(destPath, content);
    console.log(`✅ Created: ${newFileName}`);
});

console.log(`\n✨ Module "${moduleName}" is ready at ${destination}`);
console.log(`   Folder: ${moduleName}/ (plural)`);
console.log(`   Files: ${singularName}.* (singular)`);