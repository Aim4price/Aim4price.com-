import type {NextRequest} from 'next/server';
import {groupReport} from '../group-report';

export function POST(request:NextRequest) {
  return groupReport(request,'Licence renewal partner');
}
