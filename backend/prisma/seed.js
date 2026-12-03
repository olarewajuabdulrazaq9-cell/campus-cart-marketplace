import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const categories = [
    ['Home Appliances', 'home-appliances'], ['Electronics', 'electronics'], ['Gadgets', 'gadgets'],
    ['Furniture', 'furniture'], ['Kitchen Appliances', 'kitchen-appliances'],
    ['Generators and Power Solutions', 'generators-and-power-solutions'], ['Other Student Essentials', 'other-student-essentials']
  ];
  for (const [name, slug] of categories) await prisma.category.upsert({ where: { slug }, update: { name }, create: { name, slug } });

  await prisma.siteSettings.upsert({
    where: { id: 'main' },
    update: {},
    create: { id: 'main', displayName: 'Campus Cart', parentCompanyName: 'AN NUUR TECH SOLUTION LTD', registrationNumber: 'RC 7237411', whatsappNumber: '08167927189', officialPhone: '09073294600', address: 'Ogbon-Metta Street, Adjacent to Nazeem Filling Station, Oye-Ekiti, Nigeria', instagram: 'Campu.scart', announcement: 'Solar Charging Spot Available' }
  });

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    await prisma.user.upsert({
      where: { email: process.env.ADMIN_EMAIL },
      update: { role: 'ADMIN', passwordHash, accountStatus: 'ACTIVE' },
      create: { fullName: process.env.ADMIN_NAME || 'Campus Cart Administrator', email: process.env.ADMIN_EMAIL, passwordHash, whatsapp: '08167927189', role: 'ADMIN' }
    });
  }
  console.log('Campus Cart seed completed');
}

main().finally(() => prisma.$disconnect());
