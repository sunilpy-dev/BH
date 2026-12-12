import { Suspense } from "react";
import { BhaiWorkspace } from "@/components/layout/BhaiWorkspace";
import { loadAllPersonaSnapshots } from "@/lib/dashboard/snapshots";

async function WorkspaceLoader() {
  const result = await loadAllPersonaSnapshots();

  if (!result.ok) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-slate-900">
          <h1 className="text-base font-semibold text-rose-900">
            Unable to load student workspace from MongoDB
          </h1>
          <p className="mt-2 text-sm text-rose-800">{result.errorMessage}</p>
          <p className="mt-3 text-xs text-slate-700">
            Ensure local MongoDB is running at{" "}
            <code className="font-mono">mongodb://127.0.0.1:27017</code> and run{" "}
            <code className="font-mono">npm run db:seed</code> if the database is
            empty.
          </p>
        </div>
      </main>
    );
  }

  return <BhaiWorkspace initialPersonas={result.personas} />;
}

function WorkspaceSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-[1440px] space-y-4">
        <div className="h-14 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="h-[580px] animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-7" />
          <div className="h-[580px] animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-5" />
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <WorkspaceLoader />
    </Suspense>
  );
}
