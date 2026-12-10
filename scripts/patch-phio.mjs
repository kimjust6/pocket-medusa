import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const vendorDir = path.resolve(__dirname, '../node_modules/phio/vendor/ftp-deploy')

function patchFile(relPath, marker, targetSnippet, replacementSnippet, label) {
    const targetPath = path.join(vendorDir, relPath)
    if (!fs.existsSync(targetPath)) {
        return
    }

    const raw = fs.readFileSync(targetPath, 'utf8')
    const eol = raw.includes('\r\n') ? '\r\n' : '\n'
    const content = raw.replace(/\r\n/g, '\n')

    if (content.includes(marker)) {
        return
    }

    if (!content.includes(targetSnippet)) {
        console.warn(`[patch-phio] Skipping ${label}: expected snippet not found in ${targetPath}`)
        return
    }

    const updated = content.replace(targetSnippet, replacementSnippet).replace(/\n/g, eol)
    fs.writeFileSync(targetPath, updated, 'utf8')
    console.log(`[patch-phio] ${label}`)
}

// 1. Recursive SFTP folder deletion + tolerate already-removed directories
patchFile(
    'sftpSyncProvider.ts',
    'this.client.rmdir(folderPath, true)',
    [
        '        if (this.dryRun === false) {',
        '            await retryRequest(this.logger, async () => await this.client.rmdir(folderPath));',
        '        }',
    ].join('\n'),
    [
        '        if (this.dryRun === false) {',
        '            try {',
        '                await retryRequest(this.logger, async () => await this.client.rmdir(folderPath, true));',
        '            } catch (e: any) {',
        '                const message = `${e?.message ?? e}`.toLowerCase();',
        '                if (message.includes("no such directory") || message.includes("no such file") || message.includes("not found")) {',
        '                    this.logger.standard("Directory not found or already removed - skipping...");',
        '                } else {',
        '                    throw e;',
        '                }',
        '            }',
        '        }',
    ].join('\n'),
    'Patched SFTPSyncProvider.removeFolder for recursive SFTP folder deletion.'
)

// 2. Allow node_modules to be included and synced (for prod dependencies)
patchFile(
    'module.ts',
    'export const excludeDefaults = ["**/.git*", "**/.git*/**"];',
    'export const excludeDefaults = ["**/.git*", "**/.git*/**", "**/node_modules/**"];',
    'export const excludeDefaults = ["**/.git*", "**/.git*/**"];',
    'Patched excludeDefaults to allow syncing prod node_modules.'
)

// 3. Fix HashDiff prefix match so sibling files/folders sharing a prefix with a deleted folder are not skipped
patchFile(
    'HashDiff.ts',
    'itemToDelete.name.startsWith(folder.name + "/")',
    'const parentFolderExists = itemToDelete.name.startsWith(folder.name);',
    'const parentFolderExists = itemToDelete.name.startsWith(folder.name + "/");',
    'Patched HashDiff.getDiffs folder prefix check.'
)

// 4. Reconcile remote SFTP files so untracked node_modules and stale files are always deleted on prod
patchFile(
    'sftpDeploy.ts',
    'reconcileRemoteServerFiles',
    '        const serverFiles = await getServerFiles(client, logger, timings, args);',
    `        const serverFiles = await getServerFiles(client, logger, timings, args);
        await reconcileRemoteServerFiles(client, logger, args, serverFiles);`,
    'Patched sftpDeploy to reconcile remote server files for stale & node_modules cleanup.'
)

patchFile(
    'sftpDeploy.ts',
    'async function reconcileRemoteServerFiles(',
    'export async function deploySftp(args: IFtpDeployArgumentsWithDefaults, logger: ILogger, timings: ITimings): Promise<void> {',
    `async function reconcileRemoteServerFiles(
    client: SftpClient,
    logger: ILogger,
    args: IFtpDeployArgumentsWithDefaults,
    serverFiles: IFileList
): Promise<void> {
    const protectedExcludes = args.exclude.filter(
        (pattern) => pattern.startsWith("pb_data") || pattern.startsWith("pb_migrations/")
    );
    const hasTrackedNodeModules = serverFiles.data.some(
        (item) => item.name === "node_modules" || item.name.startsWith("node_modules/")
    );

    if (!hasTrackedNodeModules && (await client.exists("node_modules"))) {
        logger.all("🗑️ Removing untracked node_modules on server before syncing prod node_modules...");
        if (args["dry-run"] === false) {
            await retryRequest(logger, async () => await client.rmdir("node_modules", true));
        }
    }

    const known = new Set(serverFiles.data.map((item) => item.name));

    async function walkRemote(dir: string): Promise<void> {
        const entries = await retryRequest(logger, async () => await client.list(dir));
        for (const entry of entries) {
            if (entry.name === "." || entry.name === "..") continue;
            const relPath = dir === "." ? entry.name : \`\${dir}/\${entry.name}\`;
            if (relPath === args["state-name"]) continue;
            if (relPath === ".ftp-deploy-sync-server-state-buffer-file---delete.json") continue;

            const isDir = entry.type === "d";
            if (
                protectedExcludes.length > 0 &&
                !applyExcludeFilter({ path: relPath, isDirectory: () => isDir }, protectedExcludes)
            ) {
                continue;
            }

            if (!known.has(relPath)) {
                known.add(relPath);
                if (isDir) {
                    serverFiles.data.push({ type: "folder", name: relPath, size: undefined });
                } else {
                    serverFiles.data.push({
                        type: "file",
                        name: relPath,
                        size: entry.size,
                        hash: "__remote_untracked__",
                    });
                }
            }

            if (isDir) {
                await walkRemote(relPath);
            }
        }
    }

    await walkRemote(".");
}

export async function deploySftp(args: IFtpDeployArgumentsWithDefaults, logger: ILogger, timings: ITimings): Promise<void> {`,
    'Added reconcileRemoteServerFiles helper to sftpDeploy.ts.'
)
