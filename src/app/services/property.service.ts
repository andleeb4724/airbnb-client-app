import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class PropertyService {

  private apiUrl = 'https://localhost:7095/api/properties';

  constructor(private http: HttpClient) { }

  getAllProperties() {
    return this.http.get<any[]>('https://localhost:7095/api/properties/GetAllProperties');
  }

  getPropertyById(id: number) {
    return this.http.get<any>(`${this.apiUrl}/${id}`);
  }

  addProperty(formData: FormData): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/addProperty`, formData, {
      headers: { 'Accept': 'application/json' } // Ensure the server accepts JSON responses
    });  }

  updateProperty(id: number, formData: FormData): Observable<any> {
    return this.http.put<any>(`${this.apiUrl}/${id}`, formData);
  }
}
