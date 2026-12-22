import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-screen w-full bg-finder-backdrop flex items-center justify-center p-6">
      <div className="w-full max-w-[400px] rounded-[24px] bg-[#F5F5F7] p-8 text-center shadow-finder">
        <div className="flex items-center gap-2 mb-6">
          <span className="h-3.5 w-3.5 rounded-full bg-[#FF5F56]" />
          <span className="h-3.5 w-3.5 rounded-full bg-[#FFBD2E]" />
          <span className="h-3.5 w-3.5 rounded-full bg-[#27C93F]" />
        </div>
        <h1 className="text-[28px] font-bold text-finder-ink tracking-tight">
          Not Found
        </h1>
        <p className="text-[13.5px] text-finder-muted mt-1 mb-6">
          That Finder location does not exist.
        </p>
        <Link
          href="/"
          className="inline-block rounded-xl bg-[#39AEFA] px-5 py-2.5 text-[13.5px] font-semibold text-white hover:bg-[#249AE8] transition"
        >
          Return to Finder
        </Link>
      </div>
    </main>
  );
}
