import { exec } from "child_process";
import { promisify } from "util";
import * as os from "os";
import * as path from "path";
import * as fs from "fs/promises";
import { auditLogger } from "./auditLogger";

const execAsync = promisify(exec);

export type StartupImpact = "low" | "medium" | "high";
export type StartupKind = "registry" | "folder" | "task";

export interface StartupProgram {
  id: string;
  name: string;
  publisher: string;
  command: string;
  location: string;
  enabled: boolean;
  impact: StartupImpact;
  startupType: StartupKind;
}

export class StartupManagerService {
  async getStartupPrograms(): Promise<StartupProgram[]> {
    const programs: StartupProgram[] = [];

    try {
      if (process.platform === "win32") {
        // Get registry startup entries
        const registryPrograms = await this.getRegistryStartupPrograms();
        programs.push(...registryPrograms);

        // Get startup folder entries
        const folderPrograms = await this.getStartupFolderPrograms();
        programs.push(...folderPrograms);

        // Get scheduled task startup entries
        const taskPrograms = await this.getTaskSchedulerPrograms();
        programs.push(...taskPrograms);
      } else if (process.platform === "darwin") {
        // macOS startup items
        const macPrograms = await this.getMacStartupPrograms();
        programs.push(...macPrograms);
      } else {
        // Linux startup items
        const linuxPrograms = await this.getLinuxStartupPrograms();
        programs.push(...linuxPrograms);
      }
    } catch (error) {
      console.error("Error getting startup programs:", error);
    }

    return programs;
  }

  private async getRegistryStartupPrograms(): Promise<StartupProgram[]> {
    const programs: StartupProgram[] = [];
    const registryPaths = [
      "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
      "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
      "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce",
      "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce",
    ];

    for (const regPath of registryPaths) {
      try {
        const { stdout } = await execAsync(`reg query "${regPath}" /s`);
        const lines = stdout.split("\n");
        let currentName = "";

        for (const line of lines) {
          const trimmed = line.trim();

          // Parse registry entry
          if (
            trimmed &&
            !trimmed.startsWith("HKEY") &&
            trimmed.includes("    ")
          ) {
            const parts = trimmed.split(/\s{2,}/);
            if (parts.length >= 3) {
              const name = parts[0];
              const value = parts[2];

              programs.push({
                id: `${regPath}\\${name}`,
                name: this.extractProgramName(name, value),
                publisher: "Unknown",
                command: value,
                location: regPath,
                enabled: true,
                impact: this.calculateImpact(value),
                startupType: "registry",
              });
            }
          }
        }
      } catch {
        // Expected: the Run key may be absent; absence means no entries.
      }
    }

    return programs;
  }

  private async getStartupFolderPrograms(): Promise<StartupProgram[]> {
    const programs: StartupProgram[] = [];
    const startupFolders = [
      path.join(
        os.homedir(),
        "AppData",
        "Roaming",
        "Microsoft",
        "Windows",
        "Start Menu",
        "Programs",
        "Startup",
      ),
      "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\StartUp",
    ];

    for (const folder of startupFolders) {
      try {
        const entries = await fs.readdir(folder, { withFileTypes: true });

        for (const entry of entries) {
          if (
            entry.isFile() &&
            (entry.name.endsWith(".lnk") || entry.name.endsWith(".exe"))
          ) {
            const fullPath = path.join(folder, entry.name);
            const name = entry.name.replace(".lnk", "").replace(".exe", "");

            programs.push({
              id: fullPath,
              name,
              publisher: "Unknown",
              command: fullPath,
              location: folder,
              enabled: true,
              impact: this.calculateImpact(fullPath),
              startupType: "folder",
            });
          }
        }
      } catch {
        // Expected: the Startup folder may not exist on this profile.
      }
    }

    return programs;
  }

  private async getTaskSchedulerPrograms(): Promise<StartupProgram[]> {
    const programs: StartupProgram[] = [];

    try {
      const { stdout } = await execAsync("schtasks /query /fo CSV /nh");
      const lines = stdout.split("\n");

      for (const line of lines) {
        const parts = line.split(",");
        if (parts.length >= 3) {
          const taskName = parts[0].replace(/"/g, "");
          const taskPath = parts[2]?.replace(/"/g, "") || "";

          // Only include startup/logon tasks
          if (
            taskPath.toLowerCase().includes("startup") ||
            taskPath.toLowerCase().includes("logon")
          ) {
            programs.push({
              id: taskName,
              name: taskName,
              publisher: "Unknown",
              command: taskPath,
              location: "Task Scheduler",
              enabled: true,
              impact: this.calculateImpact(taskPath),
              startupType: "task",
            });
          }
        }
      }
    } catch {
      // Expected: schtasks may be unavailable; fall through with what we have.
    }

    return programs;
  }

  private async getMacStartupPrograms(): Promise<StartupProgram[]> {
    const programs: StartupProgram[] = [];

    try {
      // Check LaunchAgents and LaunchDaemons
      const launchDirs = this.getMacLaunchDirs();

      for (const dir of launchDirs) {
        programs.push(...(await this.getMacProgramsInDir(dir)));
      }

      programs.push(...(await this.getMacLoginItems()));

      await auditLogger.log("mac_startup_scan", "startupManager", "success", {
        programsFound: programs.length,
      });
    } catch (error) {
      console.error("Error getting macOS startup programs:", error);
      await auditLogger.log("mac_startup_scan_failed", "startupManager", "failure", {
        error: String(error),
      });
    }

    return programs;
  }

  private getMacLaunchDirs(): string[] {
    return [
      path.join(os.homedir(), "Library", "LaunchAgents"),
      "/Library/LaunchAgents",
      "/Library/LaunchDaemons",
      "/System/Library/LaunchAgents",
      "/System/Library/LaunchDaemons",
    ];
  }

  private async getMacProgramsInDir(dir: string): Promise<StartupProgram[]> {
    let entries: string[];
    try {
      entries = await fs.readdir(dir);
    } catch {
      // Directory might not exist or not be accessible
      return [];
    }

    const programs: StartupProgram[] = [];
    for (const entry of entries) {
      if (!entry.endsWith(".plist")) continue;
      programs.push(await this.buildMacStartupProgram(dir, entry));
    }
    return programs;
  }

  private async buildMacStartupProgram(dir: string, entry: string): Promise<StartupProgram> {
    const startupType: StartupKind = dir.includes("Daemon") ? "task" : "folder";
    const fullPath = path.join(dir, entry);

    try {
      // Try to parse plist file for better info
      const plistInfo = await this.parsePlistFile(fullPath);
      return {
        id: fullPath,
        name: this.plistStringField(plistInfo.label) || entry.replace(".plist", ""),
        publisher: this.extractPublisherFromPlist(plistInfo),
        command:
          this.plistStringField(plistInfo.program) ||
          this.programArgumentHead(plistInfo.programArguments) ||
          "LaunchAgent",
        location: dir,
        enabled: await this.isLaunchAgentEnabled(fullPath),
        impact: this.calculateMacImpact(plistInfo),
        startupType,
      };
    } catch {
      // If parsing fails, add basic info
      return {
        id: fullPath,
        name: entry.replace(".plist", ""),
        publisher: "Unknown",
        command: "LaunchAgent/LaunchDaemon",
        location: dir,
        enabled: true,
        impact: "medium",
        startupType,
      };
    }
  }

  private plistStringField(value: string | number | boolean | undefined): string | undefined {
    return typeof value === "string" ? value : undefined;
  }

  private programArgumentHead(value: string | number | boolean | undefined): string | undefined {
    return Array.isArray(value) && value.length > 0 ? String(value[0]) : undefined;
  }

  private async getMacLoginItems(): Promise<StartupProgram[]> {
    let stdout: string;
    try {
      ({ stdout } = await execAsync(
        "osascript -e 'tell application \"System Events\" to get the name of every login item'",
      ));
    } catch {
      // May not have permission to access login items
      return [];
    }

    return stdout
      .trim()
      .split(", ")
      .filter((item) => item && item !== "missing value")
      .map((item) => ({
        id: `loginitem-${item}`,
        name: item,
        publisher: "User Login Item",
        command: item,
        location: "Login Items",
        enabled: true,
        impact: "medium" as StartupImpact,
        startupType: "folder" as StartupKind,
      }));
  }

  /**
   * Parse a plist file to extract information
   */
  private async parsePlistFile(plistPath: string): Promise<Record<string, string | number | boolean>> {
    try {
      // Use plutil to convert plist to JSON
      const { stdout } = await execAsync(
        `plutil -convert json -o - "${plistPath}"`,
      );
      return JSON.parse(stdout);
    } catch {
      // Fallback: try to read as binary plist (simplified)
      return {};
    }
  }

  /**
   * Extract publisher from plist info
   */
  private extractPublisherFromPlist(plistInfo: Record<string, string | number | boolean | undefined>): string {
    // Try to extract from various plist fields
    const bundleId = plistInfo.CFBundleIdentifier;
    if (typeof bundleId === "string" && bundleId) {
      const parts = bundleId.split(".");
      if (parts.length > 1) {
        return parts[1]; // Usually the company name (com.company.app)
      }
    }
    return "Unknown";
  }

  /**
   * Calculate impact for macOS launch agents
   */
  private calculateMacImpact(plistInfo: Record<string, string | number | boolean | undefined>): StartupImpact {
    // Check for high impact indicators
    if (plistInfo.KeepAlive === true) {
      return "high";
    }
    if (plistInfo.RunAtLoad === true) {
      return "medium";
    }
    return "low";
  }

  /**
   * Check if a launch agent is currently enabled
   */
  private async isLaunchAgentEnabled(plistPath: string): Promise<boolean> {
    try {
      // Check if the service is loaded
      const label = path.basename(plistPath, ".plist");
      const { stdout } = await execAsync(`launchctl list | grep "${label}"`);
      return stdout.trim().length > 0;
    } catch {
      return true; // Assume enabled if we can't check
    }
  }

  private async getLinuxStartupPrograms(): Promise<StartupProgram[]> {
    const programs: StartupProgram[] = [];

    try {
      // Check autostart directories
      const autostartDirs = [
        path.join(os.homedir(), ".config", "autostart"),
        "/etc/xdg/autostart",
      ];

      for (const dir of autostartDirs) {
        try {
          const entries = await fs.readdir(dir);

          for (const entry of entries) {
            if (entry.endsWith(".desktop")) {
              const fullPath = path.join(dir, entry);

              programs.push({
                id: fullPath,
                name: entry.replace(".desktop", ""),
                publisher: "Unknown",
                command: fullPath,
                location: dir,
                enabled: true,
                impact: "medium",
                startupType: "folder",
              });
            }
          }
        } catch (error) {
          // Directory might not exist
        }
      }
    } catch (error) {
      console.error("Error getting Linux startup programs:", error);
    }

    return programs;
  }

  private extractProgramName(name: string, command: string): string {
    // Try to extract a readable name from the command
    const match = /\\([^\\]+)\.(exe|dll)/i.exec(command);
    if (match) {
      return match[1];
    }
    return name;
  }

  private calculateImpact(command: string): StartupImpact {
    const lowerCommand = command.toLowerCase();

    // High impact programs
    if (
      lowerCommand.includes("chrome") ||
      lowerCommand.includes("firefox") ||
      lowerCommand.includes("edge") ||
      lowerCommand.includes("spotify") ||
      lowerCommand.includes("discord") ||
      lowerCommand.includes("steam")
    ) {
      return "high";
    }

    // Medium impact
    if (
      lowerCommand.includes("update") ||
      lowerCommand.includes("sync") ||
      lowerCommand.includes("cloud")
    ) {
      return "medium";
    }

    return "low";
  }

  async disableStartupProgram(programId: string): Promise<boolean> {
    try {
      if (process.platform === "win32") {
        // Try to remove from registry
        if (programId.includes("HKEY")) {
          const parts = programId.split("\\\\");
          const regPath = parts.slice(0, -1).join("\\\\");
          const name = parts[parts.length - 1];

          await execAsync(`reg delete "${regPath}" /v "${name}" /f`);
          return true;
        }

        // Try to remove from startup folder (move to disabled folder)
        if (programId.includes("Startup")) {
          const disabledFolder = path.join(
            os.homedir(),
            "AppData",
            "Roaming",
            "Microsoft",
            "Windows",
            "Start Menu",
            "Programs",
            "Startup",
            "Disabled",
          );
          await fs.mkdir(disabledFolder, { recursive: true });
          const destPath = path.join(disabledFolder, path.basename(programId));
          await fs.rename(programId, destPath);
          return true;
        }
      }

      return false;
    } catch (error) {
      console.error("Error disabling startup program:", error);
      return false;
    }
  }

  async enableStartupProgram(programId: string): Promise<boolean> {
    // Implementation to re-enable a disabled startup program
    // This would require storing information about where the program was moved from
    return false;
  }
}

export const startupManagerService = new StartupManagerService();
