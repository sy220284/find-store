import { platforms } from "./core";

const instructions: Record<string, string> = {
  apk: "在安卓设备上打开 APK，核对应用名称和安装来源。若系统提示签名冲突，先备份数据并核对原安装渠道。",
  msi: "打开 Windows 安装向导，确认发布者和安装位置。若已安装旧版，先退出正在运行的程序。",
  exe: "先核对 Windows 文件属性中的发布者。安装版按向导操作，便携版放到固定目录后再启动。",
  dmg: "在 Mac 上打开磁盘映像。若窗口里有「应用程序」快捷方式，可将应用拖入，再从「应用程序」启动。",
  pkg: "在 Mac 上打开安装器，核对签名和目标磁盘后再按向导操作。",
  deb: "适用于 Debian、Ubuntu 等系统。使用系统软件安装器打开，由包管理器处理依赖。",
  rpm: "先确认发行版支持 RPM，再使用系统软件安装器打开并检查依赖。",
  appimage:
    "下载到固定目录，在文件属性里允许作为程序执行。若启动失败，查看项目对系统和 FUSE 的要求。",
};
export function PackageGuide({
  name,
  file,
  target,
  version,
  digest,
}: {
  name: string;
  file: string;
  target: string;
  version?: string;
  digest?: string;
}) {
  const ext = file.split(".").pop()?.toLowerCase() || "";
  const step = instructions[ext];
  if (!step || !platforms[target]) return null;
  return (
    <details className="packageGuide">
      <summary>
        {platforms[target]} · 如何安装 {name}
      </summary>
      <ol>
        <li>
          核对{version ? "版本 " + version + " 和" : ""}文件名 <bdi>{file}</bdi>
          。
        </li>
        <li>
          {digest
            ? "使用下载中心时等待校验通过。手动下载时可与上方 SHA-256 比对，结果不同请勿打开。"
            : "此文件暂缺校验值。先去项目的正式版页面核对来源，无法确认时请停止安装。"}
        </li>
        <li>{step}</li>
      </ol>
      <small>
        根据安装文件格式整理。最低系统版本和额外依赖请以项目说明为准。
      </small>
    </details>
  );
}
