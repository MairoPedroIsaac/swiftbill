import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/mobileAuth";
import { prisma } from "@/lib/prisma";
import { clearSignIns, tooManySignIns } from "@/lib/rateLimit";
import bcrypt from "bcrypt";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const PHOTO = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/;
const MAX_PHOTO_CHARS = 5_600_000; // about 4 MB

const profileUpdateSchema = z.object({
  name: z.string().optional(),
  image: z.string().nullable().optional(),
  removeImage: z.boolean().optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(200, "Password must be at most 200 characters").optional(),
  businessName: z.string().optional(),
  businessAddress: z.string().nullable().optional(),
  businessPhone: z.string().nullable().optional(),
  businessEmail: z.union([z.literal(""), z.string().email()]).nullable().optional(),
  defaultCurrency: z.string().optional(),
  invoicePrefix: z.string().optional(),
  // Business logo: a small PNG/JPEG/WEBP data URL made in the browser (about 600x240 max)
  businessLogo: z
    .string()
    .max(700_000, "Logo is too large")
    .regex(/^data:image\/(png|jpeg|webp);base64,/, "Logo must be a PNG, JPG or WEBP image")
    .nullable()
    .optional(),
});

export async function GET() {
  try {
    const session = await getApiSession();

    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        businessProfile: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ user });
  } catch (error) {
    console.error("Fetch profile error:", error);
    return NextResponse.json({ error: "Failed to fetch profile" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getApiSession();

    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = profileUpdateSchema.safeParse(body);
    
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid profile data", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const {
      name,
      image,
      removeImage,
      currentPassword,
      newPassword,
      businessName,
      businessAddress,
      businessPhone,
      businessEmail,
      defaultCurrency,
      invoicePrefix,
      businessLogo,
    } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      include: { businessProfile: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const updateData: { name?: string; image?: string | null; password?: string } = {};

    if (name !== undefined) {
      updateData.name = name;
    }

    if (removeImage) {
      updateData.image = null;
    } else if (image?.startsWith("data:")) {
      // Photos are stored at a public address, so only real picture types are accepted
      const match = image.length <= MAX_PHOTO_CHARS ? image.match(PHOTO) : null;
      if (!match) {
        return NextResponse.json(
          { error: "Use a PNG, JPG or WEBP photo, up to 4MB." },
          { status: 400 }
        );
      } else {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (supabaseUrl && supabaseKey) {
          const supabase = createClient(supabaseUrl, supabaseKey, {
            auth: { persistSession: false },
          });

          const contentType = match[1];
          const buffer = Buffer.from(match[2], "base64");
          const extension = contentType.split("/")[1] || "png";
          const fileName = `${user.id}-${Date.now()}.${extension}`;

          const { error: uploadError } = await supabase.storage
            .from("avatars")
            .upload(fileName, buffer, {
              contentType,
              upsert: true,
            });

          if (uploadError) {
            console.error("Avatar upload failed:", uploadError);
            return NextResponse.json(
              { error: "Failed to upload profile picture" },
              { status: 500 }
            );
          }

          const { data: publicUrlData } = supabase.storage
            .from("avatars")
            .getPublicUrl(fileName);

          updateData.image = publicUrlData.publicUrl;
        } else {
          console.warn("Supabase credentials missing, falling back to base64");
          updateData.image = image;
        }
      }
    }
    // Anything else is the photo address we already have, so there is nothing to change

    if (newPassword) {
      if (newPassword.length < 8) {
        return NextResponse.json(
          { error: "New password must be at least 8 characters long" },
          { status: 400 }
        );
      }

      if (user.password) {
        if (!currentPassword) {
          return NextResponse.json(
            { error: "Current password is required to set a new password" },
            { status: 400 }
          );
        }

        if (await tooManySignIns(session.user.email)) {
          return NextResponse.json(
            { error: "Too many tries. Please wait 15 minutes and try again." },
            { status: 429 }
          );
        }

        const isMatch = await bcrypt.compare(currentPassword, user.password);
        if (!isMatch) {
          return NextResponse.json(
            { error: "Current password is incorrect" },
            { status: 400 }
          );
        }
        await clearSignIns(session.user.email);
      }

      updateData.password = await bcrypt.hash(newPassword, 10);
    }

    // Update User core details
    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: updateData,
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
      },
    });

    // Update or Create BusinessProfile
    if (
      businessName !== undefined ||
      businessAddress !== undefined ||
      businessPhone !== undefined ||
      businessEmail !== undefined ||
      defaultCurrency !== undefined ||
      invoicePrefix !== undefined ||
      businessLogo !== undefined
    ) {
      await prisma.businessProfile.upsert({
        where: { userId: user.id },
        update: {
          // Only touch the fields that were sent, so one change never clears the others
          ...(businessName !== undefined ? { name: businessName || "My Business" } : {}),
          ...(businessAddress !== undefined ? { address: businessAddress || null } : {}),
          ...(businessPhone !== undefined ? { phone: businessPhone || null } : {}),
          ...(businessEmail !== undefined ? { email: businessEmail || null } : {}),
          ...(defaultCurrency !== undefined ? { defaultCurrency: defaultCurrency || "USD" } : {}),
          ...(invoicePrefix !== undefined ? { invoicePrefix } : {}),
          ...(businessLogo !== undefined ? { logoUrl: businessLogo } : {}),
        },
        create: {
          userId: user.id,
          name: businessName || "My Business",
          address: businessAddress || null,
          phone: businessPhone || null,
          email: businessEmail || null,
          defaultCurrency: defaultCurrency || "USD",
          invoicePrefix: invoicePrefix || "INV-",
          logoUrl: businessLogo || null,
        },
      });
    }

    const finalUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        businessProfile: true,
      },
    });

    return NextResponse.json({
      message: "Profile updated successfully",
      user: finalUser,
    });
  } catch (error) {
    console.error("Profile update error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred while updating profile" },
      { status: 500 }
    );
  }
}
