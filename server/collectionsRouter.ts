import { z } from "zod";
import { router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { collections, collectionItems } from "../drizzle/schema";
import { eq, and } from "drizzle-orm";
// Assume studentProcedure is exported from routers.ts, wait we need to extract it or import it.
// To avoid circular dependency, it's better to export studentProcedure from a core file.
