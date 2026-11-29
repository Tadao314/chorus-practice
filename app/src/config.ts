// 受付窓口（GAS の Web アプリ）の URL（W-10 ④）。公開されて困るものではない（W-06）。
// 空のままなら、サーバーにつながない「お試しモード」で動く。
// ビルドの時に VITE_GAS_URL を渡しても上書きできる。
export const GAS_URL: string = (import.meta.env.VITE_GAS_URL as string | undefined) ?? '';
